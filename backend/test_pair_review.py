"""Offline checks of the same paired CNN and public API used by the dashboard."""
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import numpy as np
from fastapi.testclient import TestClient
import optics
import pair_review
import server
import store

ROOT = Path(__file__).resolve().parents[1]
SAMPLES = ROOT / 'CyanoCNN5000' / 'Chamber_Bench'


class PairReviewTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for override in (patch.object(store, 'DATA', Path(tmp.name)),
                         patch.object(server, 'PASSWORD', ''),
                         patch.dict(os.environ, CYANO_PAIR_CNN='1', CYANO_AUTO_DEMO='0', CYANO_ENABLE_GROQ='0')):
            override.start()
            self.addCleanup(override.stop)

    def upload(self, client, stem='sim_05001'):
        files = {}
        for slot, suffix in [('before','pre'),('after','post')]:
            path = SAMPLES / f'{stem}_{suffix}.jpg'
            files[slot] = (path.name, path.read_bytes(), 'image/jpeg')
        res = client.post('/api/v1/analyze', data={'session_id':'cnn-comparison'}, files=files)
        self.assertEqual(res.status_code, 200, res.text[:200])
        return res.json()

    def test_saved_comparisons_and_switch(self):
        with TestClient(server.app) as client:
            scan = self.upload(client)
            self.assertEqual(scan['pair_cnn_status'], 'active')
            self.assertEqual(scan['summary_source'], 'local')
            self.assertIsNone(scan['cells_per_ml'])
            rows = scan['particles']
            self.assertTrue(any(p['pair_cnn_score'] is not None for p in rows))
            self.assertEqual(sum(p['model_comparison']=='review' for p in rows), scan['review_count'])
            saved=client.get('/api/v1/bench/cycles/'+scan['cycle_id']).json()
            self.assertEqual(saved['particles'], rows)
            with patch.dict(os.environ,CYANO_PAIR_CNN='0'):
                disabled=self.upload(client)
            self.assertEqual(disabled['pair_cnn_status'],'disabled')
            self.assertEqual([(p['class'],p['confidence']) for p in rows],
                             [(p['class'],p['confidence']) for p in disabled['particles']])

    def test_window_uses_one_anchor(self):
        frame=np.arange(384*512,dtype=np.uint8).reshape(384,512)
        a,b=pair_review.windows((frame,frame),dict(x=136,y=133),dict(x=141,y=149))
        np.testing.assert_array_equal(a,b)
        self.assertEqual(a.shape,(96,96))
        self.assertIsNone(pair_review.windows((frame,frame),dict(x=5,y=5),dict(x=6,y=5)))

    def test_primary_model_wins_on_disagreement(self):
        class Stub:
            def predict_proba(self, features):
                return np.tile([.1,.9],(len(features),1))
        rt=optics.get_runtime()
        with patch.object(rt,'xgb_model',Stub()),patch.object(pair_review.pair_cnn,'predict',lambda batch: np.zeros(len(batch))):
            result=optics.process_image_pair(SAMPLES/'sim_05001_pre.jpg',SAMPLES/'sim_05001_post.jpg')
        self.assertGreater(result['review_count'],0)
        self.assertTrue(all(p['class']=='cyano_gas_vesicle' for p in result['particles']))

    def test_missing_weights_and_groq(self):
        with patch.object(pair_review.pair_cnn,'WEIGHTS',Path('missing.npz')):
            with TestClient(server.app) as client:
                scan=self.upload(client)
            self.assertEqual(scan['pair_cnn_status'],'unavailable')
            self.assertTrue(all(p['pair_cnn_score'] is None for p in scan['particles']))
        with patch.dict(os.environ,CYANO_ENABLE_GROQ='1'),patch.object(server,'GROQ_API_KEY',''):
            self.assertEqual(server.screening_note(1,4,0,1)[1],'local_fallback')

    def test_video(self):
        with TestClient(server.app) as client:
            files={}
            for slot in ('before','after'):
                path=ROOT/f'test_{slot}_pulse.mp4'
                files[slot]=(path.name,path.read_bytes(),'video/mp4')
            res=client.post('/api/v1/analyze',data={'session_id':'paired-video'},files=files)
            self.assertEqual(res.status_code,200,res.text[:250])
            data=res.json()
            self.assertEqual(data['mode'],'video')
            self.assertIn(data['pair_cnn_status'],('active','no_valid_crops','no_matches'))

if __name__=='__main__':
    unittest.main()
