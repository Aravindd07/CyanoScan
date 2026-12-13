import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import numpy as np
from fastapi.testclient import TestClient
import optics
import server
import store as st
import export_pairs
import mock_edge


class BackendTest(unittest.TestCase):
    def setUp(self):
        self.work=tempfile.TemporaryDirectory()
        self.addCleanup(self.work.cleanup)
        override=patch.object(st,'DATA',Path(self.work.name)/'db');override.start();self.addCleanup(override.stop)
        env=patch.dict(os.environ,CYANO_AUTO_DEMO='0');env.start();self.addCleanup(env.stop)
        self.client=TestClient(server.app)
        self.client.__enter__();self.addCleanup(self.client.__exit__,None,None,None)

    def test_ui_contract(self):
        for path in ('/','/bench','/live-feed','/api/v1/stations','/api/v1/stations/st-alpha/dashboard',
                     '/api/v1/stations/st-alpha/summary','/api/v1/particles','/api/v1/stations/st-alpha/forecast',
                     '/api/v1/alerts','/api/v1/alerts/settings','/api/v1/calibration','/api/v1/reports',
                     '/api/v1/settings','/api/v1/search?q=alpha','/stream/st-alpha?still=true'):
            self.assertEqual(self.client.get(path).status_code,200,path)
        self.assertNotIn('Qpe().finally',next((server.DIST/'assets').glob('index-*.js')).read_text())
        self.assertIn('/bench',self.client.get('/').text)
        self.assertTrue(self.client.get('/api/v1/reports/st-alpha?format=pdf').content.startswith(b'%PDF'))
        self.assertIn('source',self.client.get('/api/v1/reports/all?format=csv').text)
        self.assertEqual(self.client.get('/api/v1/reports?from=2030-01-01&to=2020-10-04').status_code,422)

    def test_settings_notifications_calibration(self):
        a=self.client.get('/api/v1/alerts').json()[0]
        url='/api/v1/alerts/'+a['id']+'/ack'
        stamp=self.client.post(url).json()['acknowledgedAt']
        self.assertEqual(self.client.post(url).json()['acknowledgedAt'],stamp)
        cfg=self.client.get('/api/v1/alerts/settings').json();cfg['cellsWarningThreshold']=26000
        self.assertEqual(self.client.put('/api/v1/alerts/settings',json=cfg).status_code,200)
        self.assertEqual(self.client.get('/api/v1/settings').json()['thresholds']['cellsPerMlWarning'],26000)
        blob=self.client.post('/api/v1/calibration/self-check').json()['runs'][0]
        self.assertEqual((blob['source'],blob['simulantRecoveryPct']),('simulated',100.))
        target='/api/v1/stations/st-alpha'
        self.assertEqual(self.client.patch(target,json={'status':'offline'}).status_code,200)
        self.assertEqual(self.client.post(target+'/pulse').status_code,409)
        self.assertEqual(self.client.patch(target,json={'status':'online'}).status_code,200)
        p=self.client.get('/api/v1/particles').json()['items'][0]
        self.assertEqual(self.client.patch('/api/v1/particles/'+p['id']+'/confirmation',json={'confirmationStatus':'pending_elisa'}).status_code,200)
        self.assertEqual(self.client.get('/api/v1/particles/'+p['id']).json()['confirmationStatus'],'pending_elisa')

    def test_ingest_atomicity_and_websocket(self):
        url='/api/v1/ingest/cycle';head={'X-API-Key':server.EDGE}
        payload=st.mock('st-alpha')
        self.assertEqual(self.client.post(url,json=payload).status_code,401)
        with self.client.websocket_connect('/ws/stations/st-alpha') as ws:
            self.assertTrue(self.client.post(url,json=payload,headers=head).json()['created'])
            event=ws.receive_json()
            self.assertEqual(event['type'],'cycle_result')
            self.assertEqual(event['data']['cycleId'],payload['id'])
        self.assertFalse(self.client.post(url,json=payload,headers=head).json()['created'])
        payload['ph']=6.4
        self.assertEqual(self.client.post(url,json=payload,headers=head).status_code,409)
        payload['id']='rollback-check'
        self.assertEqual(self.client.post(url,json=payload,headers=head).status_code,409)
        self.assertEqual(self.client.get('/api/v1/cycles/rollback-check/particles').status_code,404)
        self.assertEqual(self.client.post(url,json=payload,headers={**head,'Origin':'https://unrelated.invalid'}).status_code,403)

    def test_recordings(self):
        a,b=optics.fixture()
        files={}
        for name,frames in [('before',a),('after',b)]:
            dest=Path(self.work.name)/(name+'.mp4')
            subprocess.run([optics.ffmpeg(),'-loglevel','error','-f','rawvideo','-pix_fmt','gray','-s','512x384','-r','6','-i','pipe:0',
                            '-c:v','mpeg4','-q:v','2','-threads','1',str(dest)],input=frames.tobytes(),check=True)
            files[name]=(dest.name,dest.read_bytes(),'video/mp4')
        r=self.client.post('/api/v1/bench/analyze',data={'session_id':'test-session','metadata_json':'{"ph":7.4}'},files=files)
        self.assertEqual(r.status_code,200,r.text)
        data=r.json();ps=data['particles']
        self.assertEqual(len(ps),4)
        self.assertTrue(all(p['class']=='uncertain' and p['confidence'] is None for p in ps))
        self.assertLess(ps[0]['brightness_delta'],-.05)
        self.assertGreater(ps[0]['sink_velocity_delta_px_s'],3)
        self.assertLess(max(abs(p['brightness_delta']) for p in ps[1:]),.02)
        self.assertIsNone(ps[0]['sink_velocity_delta_mm_s'])
        self.assertEqual(self.client.get(ps[0]['after_url']).status_code,200)
        self.assertEqual(self.client.get('/api/v1/bench/cycles/'+data['cycle_id']).json()['session_id'],'test-session')
        self.assertIsNone(self.client.get('/api/v1/stations/chamber/summary').json()['cells_ml'])
        self.assertEqual(export_pairs.export(Path(self.work.name)/'export'),4)
        self.assertIn('recorded',self.client.get('/api/v1/reports/chamber').text)
        saved=self.client.get('/api/v1/bench/cycles/'+data['cycle_id']).json()
        self.assertEqual(saved['ph'],7.4)
        self.assertTrue((st.DATA/'media'/data['cycle_id']/saved['originals']['before']).is_file())
        files['before']=('bad.mp4',b'not video','video/mp4')
        self.assertEqual(self.client.post('/api/v1/bench/analyze',data={'session_id':'bad'},files=files).status_code,422)

    def test_missing_and_stationary_targets(self):
        a,b=optics.fixture()
        result=optics.analyze(a,b*0,Path(self.work.name)/'lost')
        self.assertTrue(all(p['brightness_delta'] is None for p in result['particles']))
        blank=np.full((5,384,512),45,dtype=np.uint8)
        self.assertEqual(optics.analyze(blank,blank,Path(self.work.name)/'empty')['particles'],[])

    def test_login(self):
        with patch.object(server,'PASSWORD','test-only-secret'):
            self.assertEqual(self.client.get('/api/v1/stations').status_code,401)
            self.assertEqual(self.client.post('/login',data={'password':'wrong'}).status_code,401)
            r=self.client.post('/login',data={'password':'test-only-secret'},follow_redirects=False)
            self.assertEqual(r.status_code,303)
            self.assertEqual(self.client.get('/api/v1/stations').status_code,200)

    def test_hardware_runtime_and_mock_edge_ingest(self):
        hw=self.client.get('/api/v1/system/hardware')
        self.assertEqual(hw.status_code,200)
        body=hw.json()
        self.assertIn(body['device'],('cuda:0','cpu'))
        with patch.dict(os.environ,CYANO_DEVICE='cpu'):
            cpu_rt=optics.VisionRuntime()
            self.assertEqual(cpu_rt.device,'cpu')
            self.assertFalse(cpu_rt.cuda_available)
        payload=mock_edge.generate_cycle_payload('st-alpha',1)
        r=self.client.post('/api/v1/ingest/cycle',json=payload,headers={'X-API-Key':server.EDGE})
        self.assertEqual(r.status_code,200,r.text)
        self.assertTrue(r.json()['created'])

if __name__=='__main__':unittest.main()
