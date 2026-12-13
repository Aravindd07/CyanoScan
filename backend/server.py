import asyncio
import csv
import io
import json
import os
import secrets
import sqlite3
import tempfile
import shutil
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager, suppress
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Annotated, Literal
from urllib.parse import urlsplit

import jwt
from fastapi import APIRouter, FastAPI, File, Form, Header, HTTPException, Query, Request, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, FiniteFloat, model_validator
from reportlab.pdfgen.canvas import Canvas
from starlette.concurrency import run_in_threadpool
from starlette.middleware.trustedhost import TrustedHostMiddleware

try:
    from dotenv import load_dotenv
    load_dotenv(Path(__file__).resolve().parents[1] / ".env", override=False)
except ImportError:
    pass

import optics
import store as st
import particle_registry as registry

try:
    from groq import Groq
except ImportError:
    Groq = None

ROOT=Path(__file__).resolve().parent
GROQ_API_KEY = os.environ.get("GROQ_API_KEY", "")
DIST=ROOT.parent/'dist'
EDGE=os.environ.get('CYANO_EDGE_KEY') or secrets.token_urlsafe(32)
PASSWORD=os.environ.get('CYANO_PASSWORD','')
SIGN=os.environ.get('CYANO_JWT_SECRET') or secrets.token_urlsafe(48)
clients={}
limits=defaultdict(deque)
bench_lock=asyncio.Lock()
api=APIRouter(prefix='/api/v1')

def fail(msg,status=400):
    raise HTTPException(status,msg)

def session_ok(token):
    if not PASSWORD: return True
    try: return jwt.decode(token or '',SIGN,algorithms=['HS256'],audience='cyanoscan')['sub']=='operator'
    except jwt.PyJWTError: return False

def _is_loopback_host(host_str):
    hostname=(host_str or '').split(':')[0].lower()
    return hostname in ('localhost','127.0.0.1')

def same_origin(headers):
    origin=headers.get('origin')
    if not origin: return True
    origin_netloc=urlsplit(origin).netloc
    req_host=headers.get('host','')
    if origin_netloc==req_host: return True
    return _is_loopback_host(origin_netloc) and _is_loopback_host(req_host)

async def broadcast(s,kind,data):
    for sock,station in list(clients.items()):
        if station in (s,'all'):
            try: await asyncio.wait_for(sock.send_json(dict(type=kind,data=data)),1)
            except Exception: clients.pop(sock,None)

async def publish(e):
    await broadcast(e['stationId'],'cycle_result',e)
    await broadcast(e['stationId'],'risk_update',e)
    if e.get('alertTriggered'): await broadcast(e['stationId'],'alert',e['alertTriggered'])

async def clock():
    while True:
        await asyncio.sleep(10)
        if os.environ.get('CYANO_AUTO_DEMO','1')=='1':
            for s in st.STATIONS:
                with st.db(True) as c:
                    if not registry.running(c): break
                    if status(c,s)!='online': continue
                    event,_=st.insert(c,st.mock(s))
                await publish(event)

@asynccontextmanager
async def lifespan(app):
    st.initialize()
    registry.initialize()
    optics.get_runtime()
    task=asyncio.create_task(clock())
    from notify import worker
    delivery=asyncio.create_task(worker())
    yield
    for t in (task,delivery):
        t.cancel()
        with suppress(asyncio.CancelledError): await t

app=FastAPI(title='CyanoScan chamber backend',version='1.0-phase1',lifespan=lifespan)
app.add_middleware(TrustedHostMiddleware,allowed_hosts=os.getenv('CYANO_HOSTS','localhost,127.0.0.1,testserver').split(','))
@app.middleware('http')
async def access(req:Request,next_handler):
    path=req.url.path
    if not same_origin(req.headers) and req.method not in ('GET','HEAD','OPTIONS'):
        return JSONResponse({'detail':'Cross-origin write refused'},403)
    if path.startswith(('/api/','/bench','/media/','/stream/','/docs','/openapi.json')) and path!='/api/v1/ingest/cycle':
        if not session_ok(req.cookies.get('cyano_session')):
            return JSONResponse({'detail':'Sign in at /login'},401) if path.startswith('/api') else RedirectResponse('/login')
    if PASSWORD and path=='/' and not session_ok(req.cookies.get('cyano_session')): return RedirectResponse('/login')
    if req.method not in ('GET','HEAD','OPTIONS'):
        key=(req.client.host if req.client else '',path=='/login')
        q=limits[key]; current=time.monotonic()
        while q and q[0]<current-60: q.popleft()
        if len(q)>=(8 if key[1] else 90): return JSONResponse({'detail':'Try again in one minute'},429)
        q.append(current)
    return await next_handler(req)

@app.get('/login',response_class=HTMLResponse)
def login_page():
    return '<title>CyanoScan sign in</title><form method="post"><h1>CyanoScan operator</h1><label>Password <input type="password" name="password" required></label> <button>Sign in</button></form>'

@app.post('/login')
def login(req:Request,password:str=Form(...)):
    if not PASSWORD or not secrets.compare_digest(PASSWORD.encode(),password.encode()): fail('Invalid sign-in',401)
    token=jwt.encode(dict(sub='operator',aud='cyanoscan',exp=st.now()+timedelta(hours=8)),SIGN,algorithm='HS256')
    r=RedirectResponse('/',303);r.set_cookie('cyano_session',token,httponly=True,samesite='strict',secure=req.url.scheme=='https',max_age=28800)
    return r

def status(c,s):
    row=c.execute('SELECT status FROM stations WHERE id=?',(s,)).fetchone()
    if not row: fail('Unknown station',404)
    return row[0]

def record(c,table,id):
    r=c.execute(f'SELECT item FROM {table} WHERE id=?',(id,)).fetchone()
    if not r: fail('Record not found',404)
    return json.loads(r[0])

def station(c,s):
    state=status(c,s)
    if s not in st.STATIONS: fail('Use /bench for recorded chamber data',422)
    name,loc,lat,lng=st.STATIONS[s]; hist=st.history(c,s,12); latest=hist[-1]
    track=st.buoy_track(c,s,lat,lng,12)
    cur_lat=track[-1]['lat'] if track else lat
    cur_lng=track[-1]['lng'] if track else lng
    return dict(id=s,code=s[3:].upper(),name=name,locationLabel=loc,status=state,riskLevel=latest['riskLevel'],
        riskScore=latest['riskScore'],latitude=cur_lat,longitude=cur_lng,lastSeenAt=latest['timestamp'],
        currentCellsPerMl=latest['cellsPerMl'],toxicFractionPct=latest['toxicFractionPct'],pulseSuccessPct=latest['pulseSuccessPct'],
        mjpegStreamUrl='/stream/'+s,source='simulated',lat=cur_lat,lng=cur_lng,last_seen=latest['timestamp'],risk_level=latest['riskLevel'],
        buoyTrack=track)

@api.get('/system/hardware')
def hardware_status():
    return optics.get_runtime().status()

@api.get('/stations')
def stations():
    with st.db() as c: return [station(c,s) for s in st.STATIONS]

class PatchStation(BaseModel):
    status:Literal['online','offline','calibrating']|None=None
    mjpegStreamUrl:str|None=None

@api.patch('/stations/{s}')
async def update_station(s:str,p:PatchStation):
    with st.db(True) as c:
        status(c,s)
        if p.mjpegStreamUrl: fail('This release serves the station replay at /stream/{station}.')
        if p.status: c.execute('UPDATE stations SET status=? WHERE id=?',(p.status,s))
        result=station(c,s)
    await broadcast(s,'station_status',dict(stationId=s,status=result['status'],updatedAt=st.stamp(st.now())))
    await broadcast(s,'status',result)
    return result

def quality(raw):
    vals=[]
    for key,field,label,unit,lo,hi,a,b in [('temperatureC','temperature','Temperature','°C',0,40,12,24),
        ('turbidityNtu','turbidity','Turbidity','NTU',0,30,.5,8),('ph','ph','pH','pH',0,14,6.5,8.2),
        ('lightPar','light','Light','µmol/m²/s',0,1800,150,950)]:
        v=raw.get(field)
        if v is not None: vals.append(dict(key=key,label=label,value=v,unit=unit,min=lo,max=hi,optimalMin=a,optimalMax=b,status='optimal' if a<=v<=b else 'watch'))
    return vals

@api.get('/stations/{s}/summary')
def summary(s:str):
    with st.db() as c:
        status(c,s); hist=st.history(c,s,1)
        if not hist: return dict(station_id=s,cycle=None,cells_ml=None,risk=None)
        e=hist[-1]; raw=json.loads(c.execute('SELECT raw FROM cycles WHERE id=?',(e['cycleId'],)).fetchone()[0])
        return dict(station_id=s,cycle=e['cycleId'],cells_ml=e['cellsPerMl'],risk=e['riskLevel'],source=e['source'],
                    pulse_success_pct=e['pulseSuccessPct'],uncertainty_pct=100*e['uncertainCount']/max(1,len(raw['particles'])),sensor_readings=quality(raw))

@api.get('/stations/{s}/dashboard')
def dashboard(s:str):
    with st.db() as c:
        station_row=station(c,s); hist=st.history(c,s,15)
        e=hist[-1]; raw=json.loads(c.execute('SELECT raw FROM cycles WHERE id=?',(e['cycleId'],)).fetchone()[0])
        first=c.execute('SELECT item FROM particles WHERE cycle=? ORDER BY rowid LIMIT 1',(e['cycleId'],)).fetchone()
        p=json.loads(first[0]) if first else None
        counts=[sum(x[k] for x in hist) for k in ('toxicFlaggedCount','nonToxicCount','uncertainCount')]
        series=[{**x,'label':x['timestamp'][11:16]} for x in hist]
        return dict(**{k:e[k] for k in ('riskLevel','riskScore','pulseSuccessPct','toxicFractionPct','modelConfidencePct')},
            station=station_row,cycleCounts=series[-8:],featuredParticle=p,selectedParticleDefault=p,
            pulsePressureKpa=max(raw['pressure_curve'],default=0),pulseDurationMs=raw.get('pulse_duration_ms'),
            liveCellsPerMl=e['cellsPerMl'],liveSeries=series,classificationCounts=dict(cyanoCount=counts[0],nonResponsiveCount=counts[1],uncertainCount=counts[2],totalCount=sum(counts)),
            forecast72h=st.forecast(c,s)['series'],waterQuality=quality(raw),latestCycleId=e['cycleId'],updatedAt=e['timestamp'],
            honestScopeNote='Simulated station. Particle classes, confidence, sensor readings and concentrations are fixture values. Open Chamber bench to measure your recordings.')

@api.post('/stations/{s}/pulse')
async def pulse(s:str):
    with st.db(True) as c:
        if status(c,s)!='online' or s not in st.STATIONS: fail('Only online demo stations can run a simulated pulse',409)
        e,_=st.insert(c,st.mock(s))
    await publish(e)
    return e

def range_sql(s,start,end):
    terms=[];args=[]
    if s and s!='all': terms.append('station=?');args.append(s)
    for val,op in ((start,'>='),(end,'<=')):
        if not val: continue
        try:
            if len(val)==10:
                d=date.fromisoformat(val)
                dt=datetime.combine(d,datetime.min.time(),tzinfo=st.timezone.utc)
                if op=='<=': dt+=timedelta(days=1,microseconds=-1)
            else:
                dt=datetime.fromisoformat(val.replace('Z','+00:00'))
                if not dt.tzinfo: fail('Include a timezone in timestamps',422)
            terms.append('ts'+op+'?');args.append(st.stamp(dt))
        except ValueError: fail('Use ISO dates or timestamps',422)
    if start and end and args[-2]>args[-1]: fail('Invalid date range',422)
    return (' WHERE '+' AND '.join(terms) if terms else ''),args

@api.get('/stations/{s}/cycles')
def cycles(s:str,start:str|None=Query(None,alias='from'),to:str|None=None):
    cond,args=range_sql(s,start,to)
    with st.db() as c:
        status(c,s)
        return [json.loads(r[0]) for r in c.execute('SELECT event FROM cycles'+cond+' ORDER BY ts DESC',args)]

@api.get('/cycles/{id}/particles')
def cycle_particles(id:str):
    with st.db() as c:
        if not c.execute('SELECT 1 FROM cycles WHERE id=?',(id,)).fetchone(): fail('Unknown cycle',404)
        return [json.loads(r[0]) for r in c.execute('SELECT item FROM particles WHERE cycle=? ORDER BY rowid',(id,))]

api.include_router(registry.router)

@api.get('/particles/{id}')
def particle(id:str):
    with st.db() as c: return record(c,'particles',id)

class Confirm(BaseModel):
    confirmationStatus:Literal['not_required','pending_elisa','confirmed_microcystin','non_toxic_strain']

@api.patch('/particles/{id}/confirmation')
def confirm(id:str,v:Confirm):
    with st.db(True) as c:
        p=record(c,'particles',id);p.update(v.model_dump())
        c.execute('UPDATE particles SET item=? WHERE id=?',(json.dumps(p),id))
        return p

@api.get('/stations/{s}/forecast')
def forecast(s:str,request:Request):
    with st.db() as c:
        status(c,s)
        if not request.query_params:
            row=c.execute('SELECT item FROM forecasts WHERE station=?',(s,)).fetchone()
            if row: return json.loads(row[0])
        try:
            drivers={k:float(v) for k,v in request.query_params.items() if k in st.DRIVERS}
            if any(not -100<=v<=10000 for v in drivers.values()): raise ValueError()
        except ValueError: fail('Invalid scenario driver',422)
        return st.forecast(c,s,drivers)

class Thresholds(BaseModel):
    cellsPerMlWarning:float=Field(gt=0,le=1e9)
    cellsPerMlCritical:float=Field(gt=0,le=1e9)
    toxicFractionWarningPct:float=Field(ge=0,le=100)
    toxicFractionCriticalPct:float=Field(ge=0,le=100)
    pulseSuccessMinPct:float=Field(ge=0,le=100)
    @model_validator(mode='after')
    def ordered(self):
        if self.cellsPerMlCritical<=self.cellsPerMlWarning or self.toxicFractionCriticalPct<self.toxicFractionWarningPct:
            raise ValueError('Check the order of warning and critical thresholds')
        return self

class Settings(BaseModel):
    thresholds:Thresholds|None=None
    apiBaseUrl:str='/api/v1'
    wsUrl:str|None=None

def settings_view(c,req):
    return dict(thresholds=st.preference(c,'thresholds',st.DEFAULTS),apiBaseUrl='/api/v1',
        wsUrl=('wss' if req.url.scheme=='https' else 'ws')+'://'+req.url.netloc+'/ws/telemetry',
        apiKeyMasked='Server configured',telegramWebhookMasked='Server configured externally')

@api.get('/settings')
def settings(req:Request):
    with st.db() as c: return settings_view(c,req)

@api.put('/settings')
def save_settings(req:Request,body:Settings):
    with st.db(True) as c:
        current=settings_view(c,req)
        if body.apiBaseUrl!='/api/v1' or body.wsUrl not in (None,current['wsUrl']): fail('Use the same-origin endpoints shown here',422)
        if body.thresholds: st.save_pref(c,'thresholds',body.thresholds.model_dump())
        return settings_view(c,req)

class Channels(BaseModel):
    smsEnabled:bool;emailEnabled:bool;telegramEnabled:bool
    smsRecipient:str=Field(max_length=48);emailRecipient:str=Field(max_length=254);telegramChatId:str=Field(max_length=64)
    cellsWarningThreshold:float;cellsCriticalThreshold:float;toxicFractionWarningPct:float;pulseSuccessMinPct:float

def channel_view(c):
    t=st.preference(c,'thresholds',st.DEFAULTS)
    return dict(**st.preference(c,'channels',st.CHANNELS),cellsWarningThreshold=t['cellsPerMlWarning'],
        cellsCriticalThreshold=t['cellsPerMlCritical'],toxicFractionWarningPct=t['toxicFractionWarningPct'],pulseSuccessMinPct=t['pulseSuccessMinPct'])

@api.get('/alerts/settings')
def channels():
    with st.db() as c: return channel_view(c)

@api.put('/alerts/settings')
def update_channels(body:Channels):
    v=body.model_dump()
    if any('\n' in str(x) or '\r' in str(x) for x in v.values()): fail('Invalid recipient',422)
    with st.db(True) as c:
        t=st.preference(c,'thresholds',st.DEFAULTS)
        t.update(cellsPerMlWarning=v['cellsWarningThreshold'],cellsPerMlCritical=v['cellsCriticalThreshold'],
            toxicFractionWarningPct=v['toxicFractionWarningPct'],pulseSuccessMinPct=v['pulseSuccessMinPct'])
        try: Thresholds(**t)
        except ValueError: fail('Invalid warning or critical threshold',422)
        st.save_pref(c,'thresholds',t);st.save_pref(c,'channels',{k:v[k] for k in st.CHANNELS})
        return channel_view(c)

@api.get('/alerts')
def alerts(stationId:str|None=None):
    with st.db() as c:
        return [json.loads(r[0]) for r in c.execute('SELECT item FROM alerts '+('WHERE station=?' if stationId and stationId!='all' else '')+' ORDER BY ts DESC',
            [stationId] if stationId and stationId!='all' else [])]

class Ack(BaseModel):
    operator:str=Field(default='Local operator',min_length=1,max_length=100)
@api.post('/alerts/{id}/ack')
@api.post('/alerts/{id}/acknowledge')
def ack(id:str,body:Ack=Ack()):
    with st.db(True) as c:
        a=record(c,'alerts',id)
        if not a['acknowledged']:
            a.update(acknowledged=True,acknowledgedBy=body.operator,acknowledgedAt=st.stamp(st.now()))
            c.execute('UPDATE alerts SET item=? WHERE id=?',(json.dumps(a),id))
        return a

class Reference(BaseModel):
    expected:int=Field(gt=0,le=10000000);observed:int=Field(ge=0,le=10000000)
    reference_brightness:float=Field(gt=0,le=255);measured_brightness:float=Field(ge=0,le=255)
    reference_kpa:float=Field(ge=0,le=10000);observed_kpa:float=Field(ge=0,le=10000)

def calibrate(c,s,v):
    status(c,s); synthetic=v is None
    if synthetic:
        pre,post=optics.fixture()
        v=Reference(expected=4,observed=len(optics.detect(pre[0])),reference_brightness=float(pre[0].mean()),
                    measured_brightness=float(post[0].mean()),reference_kpa=380,observed_kpa=380)
    shift=100*(v.measured_brightness/v.reference_brightness-1); recovery=100*v.observed/v.expected
    drift=v.observed_kpa-v.reference_kpa
    passed=abs(shift)<=2.5 and abs(drift)<=10 and 90<=recovery<=110
    row=dict(id='ref-'+st.uid(),timestamp=st.stamp(st.now()),station_id=s,
        operator='Local operator',status='passed' if passed else 'drift_warning',opticalDriftPct=round(shift,3),
        pulsePressureKpa=v.observed_kpa,pulseDriftKpa=drift,deltaBrightnessDirection='measured_increase' if shift>=0 else 'measured_decrease',
        measuredDeltaBrightnessPct=round(shift,3),simulantRecoveryPct=recovery,labProtocolStage='digital_reference' if synthetic else 'operator_reference',
        correction_factor=v.expected/v.observed if v.observed and passed else None,source='simulated' if synthetic else 'operator',
        notes='Digital four-target reference' if synthetic else 'Operator-supplied reference measurements')
    c.execute('INSERT INTO calibration VALUES (?,?,?,?)',(row['id'],s,row['timestamp'],json.dumps(row)))
    return row

def cal_view(c):
    rows=[json.loads(r[0]) for r in c.execute('SELECT item FROM calibration ORDER BY ts DESC LIMIT 100')]
    if not rows: rows=[calibrate(c,'st-alpha',None)]
    e=rows[0]
    return dict(overallStatus='healthy' if e['status']=='passed' else 'drift_warning',lastCheckedAt=e['timestamp'],
                opticalDriftPct=e['opticalDriftPct'],pulseDriftKpa=e['pulseDriftKpa'],runs=rows,
                experimentalSignatureNote='The built-in self-check counts four digital reference targets. Use the station calibration endpoint to log a measured reference.')

@api.get('/calibration')
def calibration():
    with st.db(True) as c: return cal_view(c)

@api.post('/calibration/self-check')
def self_check():
    with st.db(True) as c:
        calibrate(c,'st-alpha',None)
        return cal_view(c)

@api.post('/stations/{s}/calibrate')
def station_cal(s:str,v:Reference|None=None):
    with st.db(True) as c: return calibrate(c,s,v)

def report_rows(c,s,start,to):
    cond,args=range_sql(s,start,to)
    rows=[]
    for r in c.execute('SELECT raw,event FROM cycles'+cond+' ORDER BY ts DESC',args):
        raw,e=map(json.loads,r)
        if not s and raw['station_id']=='chamber': continue
        gps=raw.get('gps') or {}; station_id=e['stationId']
        confirmations={json.loads(v[0])['confirmationStatus'] for v in c.execute('SELECT item FROM particles WHERE cycle=?',(e['cycleId'],))}
        confirmations.update(r[0] for r in c.execute("SELECT status FROM registry_lab WHERE cycle=?",(e['cycleId'],)))
        lab=next((v for v in ('confirmed_microcystin','pending_elisa','non_toxic_strain') if v in confirmations),'not_required')
        rows.append(dict(cycleId=e['cycleId'],stationId=station_id,stationName=st.STATIONS.get(station_id,('Chamber bench',))[0],
            latitude=gps.get('lat'),longitude=gps.get('lng'),timestamp=e['timestamp'],cellsPerMl=e['cellsPerMl'],
            toxicFractionPct=e['toxicFractionPct'],pulseSuccessPct=e['pulseSuccessPct'],riskLevel=e['riskLevel'],labConfirmation=lab,source=e['source']))
    return rows

@api.get('/reports')
def reports(stationId:str|None=None,start:str|None=Query(None,alias='from'),to:str|None=None):
    with st.db() as c: return report_rows(c,stationId,start,to)

@api.get('/reports/{s}')
def export(s:str,format:Literal['pdf','csv']='csv',start:str|None=Query(None,alias='from'),to:str|None=None):
    with st.db() as c:
        if s!='all': status(c,s)
        rows=report_rows(c,None if s=='all' else s,start,to)
    headers={'Content-Disposition':f'attachment; filename="CyanoScan-{s}.{format}"'}
    if format=='csv':
        out=io.StringIO();w=csv.DictWriter(out,fieldnames=list(rows[0]) if rows else ['cycleId','timestamp','source'])
        w.writeheader();w.writerows(rows)
        return Response(out.getvalue(),media_type='text/csv',headers=headers)
    out=io.BytesIO();pdf=Canvas(out);y=780
    for row in [None,*rows]:
        if y<60: pdf.showPage();y=780
        if row is None:
            pdf.drawString(35,y,'CyanoScan screening log | '+s);y-=22
        else:
            pdf.setFont('Helvetica',9)
            pdf.drawString(35,y,f"{row['timestamp']}   {row['cycleId']}   {row['source']}");y-=13
            pdf.drawString(35,y,f"GPS {row['latitude']}, {row['longitude']}    cells/mL {row['cellsPerMl']}    risk {row['riskLevel']}    lab {row['labConfirmation']}");y-=21
    pdf.save()
    return Response(out.getvalue(),media_type='application/pdf',headers=headers)

@api.get('/search')
def search(q:str=Query('',max_length=120)):
    q=q.lower()
    if not q: return dict(stations=[],particles=[],cycles=[])
    sts=stations()
    with st.db() as c:
        rows=c.execute("SELECT event FROM cycles WHERE station!='chamber' AND instr(lower(id),?)>0 ORDER BY ts DESC LIMIT 12",(q,))
        cy=[json.loads(r[0]) for r in rows]
    return dict(stations=[x for x in sts if q in (x['id']+' '+x['name']+' '+x['locationLabel']).lower()],
                particles=registry.particles(search=q,kind=None,limit=12)['items'],cycles=[{**e,'stationName':st.STATIONS[e['stationId']][0]} for e in cy])

ID=Annotated[str,Field(pattern='^[A-Za-z0-9_-]{1,100}$')]
class GPS(BaseModel):
    lat:float=Field(ge=-90,le=90);lng:float=Field(ge=-180,le=180);accuracy_m:float=Field(ge=0)
class EdgeParticle(BaseModel):
    model_config=ConfigDict(populate_by_name=True,extra='forbid')
    id:ID
    label:Literal['uncertain','non_responsive','cyano_gas_vesicle']=Field(alias='class')
    confidence:float|None=Field(None,ge=0,le=1)
    species_group:str|None=Field(None,max_length=80)
    bbox:tuple[int,int,int,int]
    area_px:float=Field(ge=0,le=512*384)
    circularity:float=Field(ge=0,le=1)
    brightness_delta:FiniteFloat|None=None;contrast_delta:FiniteFloat|None=None
    sink_velocity_delta_mm_s:FiniteFloat|None=None
class Edge(BaseModel):
    model_config=ConfigDict(extra='forbid',allow_inf_nan=False)
    id:ID;station_id:ID;timestamp:AwareDatetime;source:Literal['simulated','recorded']
    particles:list[EdgeParticle]=Field(max_length=500)
    gps:GPS|None=None;temperature:FiniteFloat|None=None;turbidity:FiniteFloat|None=None;ph:float|None=Field(None,ge=0,le=14)
    light:FiniteFloat|None=None;pressure_curve:list[FiniteFloat]=Field(default_factory=list,max_length=3000)
    pulse_duration_ms:FiniteFloat|None=None;pulse_success:bool|None=None
    imaged_volume_ml:float|None=Field(None,gt=1e-12,le=10000);um_per_pixel:float|None=Field(None,gt=0,le=10000)

@api.post('/ingest/cycle')
async def ingest(v:Edge,key:str=Header('',alias='X-API-Key')):
    if not secrets.compare_digest(EDGE.encode(),key.encode()): fail('Invalid edge key',401)
    raw=v.model_dump(mode='json',by_alias=True);raw['timestamp']=st.stamp(v.timestamp)
    if v.source=='simulated':
        if v.station_id not in st.STATIONS or not v.particles or not v.imaged_volume_ml or v.pulse_success is None or not v.um_per_pixel: fail('Demo stations require a populated and scaled cycle',422)
        for p in v.particles:
            if any(x is None for x in (p.confidence,p.brightness_delta,p.contrast_delta,p.sink_velocity_delta_mm_s)): fail('Incomplete demo particle',422)
        optics.get_runtime().score_edge_particles(raw)
    elif v.station_id!='chamber' or any(p.label!='uncertain' or p.confidence is not None for p in v.particles):
        fail('Recorded cycles go to chamber with class uncertain and no model confidence during phase 1',422)
    try:
        with st.db(True) as c:
            status(c,v.station_id);e,created=st.insert(c,raw)
    except (ValueError,sqlite3.IntegrityError): fail('Conflicting cycle or particle ID',409)
    if created: await publish(e)
    return dict(id=v.id,created=created,cycle=e)

def screening_note(flagged, controls, uncertain, disagreements):
    """Optional generated summary, restricted to counts and enabled only by explicit opt-in."""
    counts = dict(flagged=flagged, non_responsive=controls, uncertain=uncertain,
                  model_disagreements=disagreements)
    local = (f"{flagged} flagged, {controls} non-responsive and {uncertain} uncertain. "
             f"{disagreements} model disagreements. Inspect the paired crops before drawing conclusions.")
    if os.getenv("CYANO_ENABLE_GROQ", "0") != "1":
        return local, "local"
    if Groq is not None and GROQ_API_KEY:
        try:
            with Groq(api_key=GROQ_API_KEY, timeout=8.0, max_retries=0) as client:
                result = client.chat.completions.create(
                    model=os.getenv("GROQ_MODEL") or "llama-3.3-70b-versatile",
                    messages=[{"role":"system","content":
                       "Describe the following simulated optical screening counts in two short sentences. "
                       "Disagreements are a subset, not extra particles. Do not infer organisms, safety, "
                       "toxin levels, concentration or give treatment advice."},
                       {"role":"user","content":json.dumps(counts)}],
                    temperature=0.1,max_tokens=125)
                text = (result.choices[0].message.content or "").strip()
                if text:
                    return text, "groq"
        except Exception:
            pass
    return local, "local_fallback"


def process_pair(pre,post,source,scale,session,recordings=(),metadata=None,mode:Literal['video','image']='video',preserve_scores:bool|None=None):
    rid='ch-'+st.uid()
    work=st.DATA/'media'/rid
    try:
        is_file_pair = isinstance(pre, (str, Path)) and isinstance(post, (str, Path))
        if mode=='image':
            result=optics.process_image_pair(pre,post,work)
        elif is_file_pair and preserve_scores is not False:
            result=optics.process_video_pair(pre,post,work)
        elif is_file_pair:
            # The legacy /bench route measures tracked motion, without class predictions.
            result=optics.analyze(optics.decode(pre),optics.decode(post),work)
        else:
            result=optics.analyze(pre,post,work)
        originals={}
        for phase,path in zip(('before','after'),recordings):
            name=phase+'-original'+path.suffix
            shutil.copyfile(path,work/name)
            originals[phase]=name
        rows=[]
        keep_scores = (mode=='image') if preserve_scores is None else preserve_scores
        for p in result.pop('particles'):
            i=p['index']; base=f'/media/{rid}/{i}'
            p_class=p.get('class','uncertain') if keep_scores else 'uncertain'
            p_conf=p.get('confidence') if keep_scores else None
            p.update(id=f'{rid}-p{i}',**{'class':p_class},confidence=p_conf,before_url=base+'-before.png',
                     after_url=base+'-after.png' if p['after_image'] else None)
            # A single pair gives a pixel shift, not a calibrated speed.
            if 'vertical_shift_px' in p:
                p['sink_velocity_delta_px_s']=None
                if not keep_scores:
                    p['model_comparison']='unavailable'
            speed=p['sink_velocity_delta_px_s']
            p['sink_velocity_delta_mm_s']=speed*scale/1000 if scale and speed is not None else None
            rows.append(p)
        if not keep_scores and 'primary_model' in result:
            result.update(primary_model=None, review_count=0)
        raw=dict(id=rid,station_id='chamber',source=source,timestamp=st.stamp(st.now()),particles=rows,
                 session_id=session,um_per_pixel=scale,originals=originals,**(metadata or {}),**result)
        with st.db(True) as c: st.insert(c,raw)
        saved_particles = cycle_particles(rid)
        toxic_particle_count = sum(1 for p in saved_particles if p.get('particleClass') in ('cyano', 'cyano_gas_vesicle'))
        non_responsive_count = sum(1 for p in saved_particles if p.get('particleClass') == 'non_responsive')
        uncertain_count = sum(1 for p in saved_particles if p.get('particleClass') == 'uncertain')
        ai_analysis, summary_source = screening_note(
            toxic_particle_count, non_responsive_count, uncertain_count, result.get("review_count",0)
        ) if source == "recorded" else (None, "local")
        return dict(
            cycle_id=rid,
            mode=result.pop('mode',mode),
            source=source,
            session_id=session,
            particles=saved_particles,
            cells_per_ml=None,
            summary_source=summary_source,
            toxic_particle_count=toxic_particle_count,
            non_responsive_count=non_responsive_count,
            uncertain_count=uncertain_count,
            ai_analysis=ai_analysis,
            **result,
        )
    except BaseException:
        shutil.rmtree(work,ignore_errors=True)
        raise

@api.post('/bench/example')
async def example():
    if bench_lock.locked(): fail('A chamber cycle is being processed. Try again shortly.',409)
    async with bench_lock:
        return await run_in_threadpool(lambda:process_pair(*optics.fixture(),'digital_fixture',None,'four-target-reference'))

class CaptureMetadata(BaseModel):
    model_config=ConfigDict(extra='forbid',allow_inf_nan=False)
    gps:GPS|None=None
    temperature:FiniteFloat|None=None
    turbidity:float|None=Field(None,ge=0)
    ph:float|None=Field(None,ge=0,le=14)
    light:FiniteFloat|None=None
    pressure_curve:list[FiniteFloat]=Field(default_factory=list,max_length=3000)
    pulse_duration_ms:float|None=Field(None,ge=0)
    pulse_success:bool|None=None
    captured_at:AwareDatetime|None=None

_VIDEO_EXTS=('.avi','.webm','.mov','.mp4')
_IMAGE_EXTS=('.jpg','.jpeg','.png')

async def _run_analyze_upload(
    before:UploadFile,
    after:UploadFile,
    session_id:str,
    mode:Literal['auto','video','image'],
    um_per_analysis_pixel:float|None,
    metadata_json:str,
    preserve_video_scores:bool,
):
    if bench_lock.locked(): fail('A chamber cycle is being processed. Try again shortly.',409)
    try: meta=CaptureMetadata.model_validate_json(metadata_json).model_dump(mode='json',exclude_none=True)
    except ValueError: fail('Invalid capture metadata. See CaptureMetadata in the README.',422)
    exts=[Path(u.filename or '').suffix.lower() for u in (before,after)]
    if mode=='auto':
        if all(e in _IMAGE_EXTS for e in exts): effective_mode='image'
        elif all(e in _VIDEO_EXTS for e in exts): effective_mode='video'
        else: fail('Use matching JPG/PNG images or MP4/MOV/WebM/AVI videos',422)
    else:
        effective_mode=mode
        allowed=_IMAGE_EXTS if effective_mode=='image' else _VIDEO_EXTS
        if any(e not in allowed for e in exts):
            fail('Use JPG, JPEG, or PNG for image mode' if effective_mode=='image' else 'Use MP4, MOV, WebM or AVI for video mode',422)
    async with bench_lock:
        with tempfile.TemporaryDirectory() as temp:
            paths=[]
            max_bytes=20*1024*1024 if effective_mode=='image' else 64*1024*1024
            for prefix,upload in [('before',before),('after',after)]:
                ext=Path(upload.filename or '').suffix.lower()
                path=Path(temp)/(prefix+ext);size=0
                with path.open('wb') as output:
                    while chunk:=await upload.read(1024*1024):
                        size+=len(chunk)
                        if size>max_bytes: fail('File exceeds size limit',413)
                        output.write(chunk)
                paths.append(path)
            try:
                def run():
                    if effective_mode=='image':
                        return process_pair(paths[0],paths[1],'recorded',um_per_analysis_pixel,session_id,paths,meta,mode='image',preserve_scores=True)
                    return process_pair(paths[0],paths[1],'recorded',um_per_analysis_pixel,session_id,paths,meta,mode='video',preserve_scores=preserve_video_scores)
                return await run_in_threadpool(run)
            except (ValueError,TimeoutError,optics.subprocess.TimeoutExpired) as exc: fail(str(exc),422)

@api.post('/analyze')
async def analyze(before:UploadFile=File(...),after:UploadFile=File(...),session_id:str=Form(...,min_length=1,max_length=80),
                  mode:Literal['auto','video','image']=Form('auto'),
                  um_per_analysis_pixel:float|None=Form(None,gt=0,le=10000),metadata_json:str=Form('{}',max_length=80000)):
    return await _run_analyze_upload(before,after,session_id,mode,um_per_analysis_pixel,metadata_json,preserve_video_scores=True)

@api.post('/bench/analyze')
async def bench_analyze(before:UploadFile=File(...),after:UploadFile=File(...),session_id:str=Form(...,min_length=1,max_length=80),
                        mode:Literal['auto','video','image']=Form('auto'),
                        um_per_analysis_pixel:float|None=Form(None,gt=0,le=10000),metadata_json:str=Form('{}',max_length=80000)):
    return await _run_analyze_upload(before,after,session_id,mode,um_per_analysis_pixel,metadata_json,preserve_video_scores=False)

@api.get('/bench/cycles/{id}')
def bench_cycle(id:str):
    with st.db() as c:
        r=c.execute("SELECT raw FROM cycles WHERE station='chamber' AND id=?",(id,)).fetchone()
        if not r: fail('Unknown chamber cycle',404)
        raw=json.loads(r[0]);raw['cycle_id']=id;raw['particles']=cycle_particles(id)
        return raw

@app.get('/bench')
def bench():
    return FileResponse(ROOT/'bench.html')

@app.get('/media/{rid}/{file}')
def media(rid:ID,file:str):
    import re
    if not re.fullmatch(r'(?:\d+-(?:before|after)\.png|(?:before|after)\.jpg)',file): fail('Unknown image',404)
    path=st.DATA/'media'/rid/file
    if not path.is_file(): fail('Image unavailable',404)
    return FileResponse(path)

@app.get('/stream/{s}')
async def stream(s:str,phase:Literal['pre','post']='post',still:bool=False):
    with st.db() as c:
        if status(c,s)=='offline': fail('Station offline',409)
        if s=='chamber':
            row=c.execute("SELECT id FROM cycles WHERE station='chamber' ORDER BY ts DESC LIMIT 1").fetchone()
            if not row: fail('Run a chamber analysis first',404)
            file=st.DATA/'media'/row[0]/('before.jpg' if phase=='pre' else 'after.jpg')
            if not file.exists(): fail('No captured frame for this cycle',404)
            images=[file.read_bytes()]
        else:
            from PIL import Image, ImageDraw
            cycle=st.history(c,s,1)[0]['cycleId']
            records=cycle_particles(cycle);images=[]
            for t in range(12):
                image=Image.new('RGB',(512,384),(20,37,33));draw=ImageDraw.Draw(image)
                for p in records:
                    x,y,w,h=p['bbox_px']
                    shift=round(t*.6) if phase=='post' and p['particleClass']=='cyano' else 0
                    box=(x,y+shift,x+w,y+h+shift)
                    color={'cyano':'#54c78d','non_responsive':'#c0c6c1','uncertain':'#edbc56'}[p['particleClass']]
                    draw.ellipse(box,fill=color)
                    draw.rectangle((x-3,y+shift-3,x+w+3,y+h+shift+3),outline=color)
                draw.text((8,356),'SIMULATED   '+cycle,fill='white')
                b=io.BytesIO();image.save(b,format='JPEG');images.append(b.getvalue())
    if still: return Response(images[0],media_type='image/jpeg')
    async def frames():
        idx=0
        while True:
            image=images[idx%len(images)]
            yield b'--frame\r\nContent-Type: image/jpeg\r\nContent-Length: '+str(len(image)).encode()+b'\r\n\r\n'+image+b'\r\n'
            idx+=1;await asyncio.sleep(1/optics.FPS)
    return StreamingResponse(frames(),media_type='multipart/x-mixed-replace; boundary=frame',headers={'X-Source':'sample-preview' if s=='chamber' else 'digital-replay'})

@app.websocket('/ws/telemetry')
@app.websocket('/ws/stations/{s}')
async def socket(ws:WebSocket,s:str='all'):
    if not session_ok(ws.cookies.get('cyano_session')) or not same_origin(ws.headers) or s not in [*st.STATIONS,'chamber','all']:
        await ws.close(code=1008);return
    await ws.accept();clients[ws]=s
    try:
        while True:
            msg=await ws.receive_json()
            if not isinstance(msg,dict): continue
            if msg.get('type')=='subscribe' and msg.get('stationId') in [*st.STATIONS,'chamber','all']:
                clients[ws]=msg['stationId']
            elif msg.get('type')=='ping': await ws.send_json(dict(type='pong',timestamp=st.stamp(st.now())))
    except (ValueError,WebSocketDisconnect,RuntimeError): pass
    finally: clients.pop(ws,None)

app.include_router(api)
app.mount('/assets',StaticFiles(directory=DIST/'assets'),name='assets')
@app.get('/favicon.svg')
def icon(): return FileResponse(DIST/'favicon.svg')
@app.get('/{route:path}')
def frontend(route:str):
    if route not in ('','live-feed','particles','stations-map','forecast','alerts','reports','calibration','help','settings'): fail('Page unavailable',404)
    return FileResponse(DIST/'index.html',headers={'Cache-Control':'no-cache'})
