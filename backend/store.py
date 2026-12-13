import hashlib
import json
import math
import os
import random
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from statistics import median

DATA=Path(os.environ.get('CYANO_DATA',Path(__file__).parent/'data')).resolve()
STATIONS={
 'st-alpha':('Station Alpha','Main reservoir intake',44.9182,-93.2614),
 'st-beta':('Station Beta','North shallow cove',44.9255,-93.253),
 'st-gamma':('Station Gamma','Treatment plant weir',44.9118,-93.271),
 'st-delta':('Station Delta','South buoy mooring',44.9065,-93.2575)}
CLASSES=('cyano_gas_vesicle','non_responsive','uncertain')
DEFAULTS=dict(cellsPerMlWarning=20000,cellsPerMlCritical=100000,toxicFractionWarningPct=18,
              toxicFractionCriticalPct=35,pulseSuccessMinPct=85)
CHANNELS=dict(smsEnabled=False,emailEnabled=False,telegramEnabled=False,smsRecipient='',
              emailRecipient='',telegramChatId='')
DRIVERS=dict(temperatureC=22.,solarPar=620.,turbidityNtu=4.,nutrientIndex=.5,windSpeedMs=2.,residenceTimeDays=3.)

def now():
    return datetime.now(timezone.utc)
def stamp(dt):
    return dt.astimezone(timezone.utc).isoformat(timespec='microseconds')
def uid():
    return uuid.uuid4().hex[:16]

@contextmanager
def db(write=False):
    DATA.mkdir(parents=True,exist_ok=True)
    c=sqlite3.connect(DATA/'station.sqlite',timeout=20)
    c.row_factory=sqlite3.Row
    try:
        c.execute('PRAGMA foreign_keys=ON')
        if write: c.execute('BEGIN IMMEDIATE')
        yield c
        c.commit()
    finally:
        c.close()

def preference(c,key,default):
    r=c.execute('SELECT value FROM preferences WHERE id=?',(key,)).fetchone()
    return json.loads(r[0]) if r else default

def save_pref(c,key,v):
    c.execute('INSERT OR REPLACE INTO preferences VALUES (?,?)',(key,json.dumps(v)))

def initialize():
    with db(True) as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS stations(id TEXT PRIMARY KEY,status TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS cycles(id TEXT PRIMARY KEY, station TEXT REFERENCES stations(id),ts TEXT, source TEXT,
          digest TEXT, raw TEXT, event TEXT);
        CREATE INDEX IF NOT EXISTS cycle_time ON cycles(station,ts);
        CREATE TABLE IF NOT EXISTS particles(id TEXT PRIMARY KEY,cycle TEXT REFERENCES cycles(id),item TEXT);
        CREATE INDEX IF NOT EXISTS particle_cycle ON particles(cycle);
        CREATE TABLE IF NOT EXISTS alerts(id TEXT PRIMARY KEY,station TEXT,ts TEXT,item TEXT);
        CREATE TABLE IF NOT EXISTS calibration(id TEXT PRIMARY KEY,station TEXT,ts TEXT,item TEXT);
        CREATE TABLE IF NOT EXISTS forecasts(station TEXT PRIMARY KEY,item TEXT);
        CREATE TABLE IF NOT EXISTS preferences(id TEXT PRIMARY KEY,value TEXT);
        CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,item TEXT);
        CREATE TABLE IF NOT EXISTS deliveries(alert TEXT,channel TEXT,status TEXT,attempts INTEGER,next_at TEXT,
          PRIMARY KEY(alert,channel));
        """)
        for s in [*STATIONS,'chamber']:
            c.execute('INSERT OR IGNORE INTO stations VALUES (?,?)',(s,'offline' if s=='st-delta' else 'online'))
        for si,s in enumerate(STATIONS):
            if not c.execute('SELECT 1 FROM cycles WHERE station=? LIMIT 1',(s,)).fetchone():
                for t in range(8):
                    insert(c,mock(s,now()-timedelta(hours=7-t),si*16+t))

def mock(s,t=None,seed=None):
    t=t or now(); rid=uid(); rng=random.Random(seed if seed is not None else rid)
    rows=[]
    num=[3,13,1,1][list(STATIONS).index(s)]+rng.randrange(2)
    for i in range(num+8):
        label=CLASSES[0] if i<num else CLASSES[2] if i==num else CLASSES[1]
        rows.append(dict(id='p-'+rid+'-'+str(i),**{'class':label},confidence=round(rng.uniform(.68,.94),2) if label!='uncertain' else .43,
            brightness_delta=round(rng.uniform(-.32,-.1) if i<num else rng.uniform(-.03,.03),3),
            contrast_delta=round(rng.uniform(-.12,.09),3),sink_velocity_delta_mm_s=round(rng.random()*.01,4),
            area_px=36+i,circularity=.78,bbox=[35+(i%7)*62,32+(i//7)*78,14,13],species_group='Simulated particle'))
    return dict(id='CY-'+s[3:].upper()+'-'+rid,station_id=s,timestamp=stamp(t),source='simulated',particles=rows,
                gps=dict(lat=STATIONS[s][2],lng=STATIONS[s][3],accuracy_m=4),temperature=22.,
                turbidity=4.,ph=7.2,light=620.,pressure_curve=[0,150,380,80,0],
                pulse_duration_ms=45,pulse_success=True,imaged_volume_ml=.0001,um_per_pixel=2.)

def risk(cells,prev,threshold):
    if cells is None: return None
    high,low=threshold['cellsPerMlCritical'],threshold['cellsPerMlWarning']
    if cells>=high or (prev=='high' and cells>=.95*high): return 'high'
    if cells>=low or (prev in ('high','elevated') and cells>=.95*low): return 'elevated'
    return 'low'

def insert(c,raw):
    s=raw['station_id']; rid=raw['id']; ts=raw['timestamp']
    digest=hashlib.sha256(json.dumps(raw,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    old=c.execute('SELECT digest,event FROM cycles WHERE id=?',(rid,)).fetchone()
    if old:
        if old['digest']!=digest: raise ValueError('Cycle ID already contains different data')
        return json.loads(old['event']),False
    parts=raw['particles']; counts=[sum(p['class']==k for p in parts) for k in CLASSES]
    synthetic=raw['source']=='simulated'
    volume=raw.get('imaged_volume_ml')
    cells=round(counts[0]/volume,2) if synthetic and volume else None
    cal=c.execute('SELECT item FROM calibration WHERE station=? AND ts<=? ORDER BY ts DESC LIMIT 1',(s,ts)).fetchone()
    factor=1.
    if cal and cells is not None:
        ref=json.loads(cal[0])
        if ref['status']=='passed' and ref['source']=='simulated' and ref['correction_factor']:
            factor=ref['correction_factor']
            cells=round(cells*factor,2)
    previous=c.execute('SELECT event FROM cycles WHERE station=? AND ts<=? ORDER BY ts DESC LIMIT 1',(s,ts)).fetchone()
    prev=json.loads(previous[0]) if previous else {}
    threshold=preference(c,'thresholds',DEFAULTS)
    level=risk(cells,prev.get('riskLevel'),threshold)
    pct=100*counts[0]/max(1,len(parts)) if synthetic else None
    success=raw.get('pulse_success')
    e=dict(stationId=s,cycleId=rid,timestamp=ts,cellsPerMl=cells,toxicFlaggedCount=counts[0],
           nonToxicCount=counts[1],uncertainCount=counts[2],toxicFractionPct=pct,
           modelConfidencePct=round(100*sum(p.get('confidence') or 0 for p in parts)/max(1,len(parts)),1) if synthetic else None,
           pulseSuccessPct=100*success if success is not None else None,riskLevel=level,
           riskScore=min(100,round(100*cells/threshold['cellsPerMlCritical'])) if cells is not None else None,
           source=raw['source'],count_correction_factor=factor if cells is not None else None,
           gps=raw.get('gps'))
    c.execute('INSERT INTO cycles VALUES (?,?,?,?,?,?,?)',(rid,s,ts,raw['source'],digest,json.dumps(raw),json.dumps(e)))
    for p in parts:
        box=p.get('bbox') or [0]*4
        scale=raw.get('um_per_pixel')
        v=p.get('sink_velocity_delta_mm_s')
        item={**p,'confidence_probability':p.get('confidence'),'confidence':100*p['confidence'] if p.get('confidence') is not None else None,
            'stationId':s,'cycleId':rid,'timestamp':ts,'source':raw['source'],'speciesGroup':p.get('species_group') or 'Unassigned',
            'particleClass':'cyano' if p['class']==CLASSES[0] else p['class'],'bbox_px':box,
            'bbox':dict(zip(('xPct','yPct','wPct','hPct'),[100*b/d for b,d in zip(box,(512,384,512,384))])),
            'deltaBrightnessPct':100*p['brightness_delta'] if p.get('brightness_delta') is not None else None,
            'deltaContrastPct':100*p['contrast_delta'] if p.get('contrast_delta') is not None else None,
            'sinkingVelocityUmPerS':1000*v if v is not None else None,'areaUm2':p['area_px']*scale**2 if scale and p.get('area_px') else None,
            'visualSeed':int(hashlib.sha256(p['id'].encode()).hexdigest()[:5],16),
            'gradCamHotspots':[], 'gradcam_url':None,'uncertain':p['class']=='uncertain',
            'preIntensity':100 if synthetic else None,'postIntensity':100*(1+p['brightness_delta']) if synthetic and p.get('brightness_delta') is not None else None,
            'confirmationStatus':'not_required','notes':p.get('reason') or ('Synthetic fixture label' if synthetic else 'Awaiting a trained classifier')}
        c.execute('INSERT INTO particles VALUES (?,?,?)',(p['id'],rid,json.dumps(item)))
    create_alert(c,raw,e,threshold)
    c.execute('UPDATE cycles SET event=? WHERE id=?',(json.dumps(e),rid))
    if synthetic: save_forecast(c,s)
    return e,True

def create_alert(c,raw,e,threshold):
    if e['cellsPerMl'] is None: return
    level=e['riskLevel']; reasons=[]
    if level in ('elevated','high'): reasons.append('Concentration threshold')
    if e['toxicFractionPct']>=threshold['toxicFractionWarningPct']: reasons.append('Flagged fraction')
    if e['pulseSuccessPct'] is not None and e['pulseSuccessPct']<threshold['pulseSuccessMinPct']: reasons.append('Pulse quality')
    if not reasons: return
    s=e['stationId']; t=datetime.fromisoformat(e['timestamp'])
    severity='critical' if level=='high' else 'warning'
    recent=c.execute('SELECT item FROM alerts WHERE station=? AND ts BETWEEN ? AND ? ORDER BY ts DESC',
                     (s,stamp(t-timedelta(minutes=15)),stamp(t))).fetchall()
    if any(json.loads(row[0])['severity']==severity for row in recent): return
    a=dict(id='a-'+uid(),stationId=s,stationName=STATIONS[s][0],cycleId=e['cycleId'],severity=severity,
           title='Demo screening threshold crossed',message=', '.join(reasons),timestamp=stamp(t),acknowledged=False,
           source=raw['source'],gps=raw.get('gps'),recommendedAction='Review the cycle and its source.')
    c.execute('INSERT INTO alerts VALUES (?,?,?,?)',(a['id'],s,a['timestamp'],json.dumps(a)))
    e['alertTriggered']=a

def history(c,s,limit=100):
    return [json.loads(r[0]) for r in c.execute('SELECT event FROM cycles WHERE station=? ORDER BY ts DESC,id DESC LIMIT ?',(s,limit))][::-1]

def buoy_track(c,s,fallback_lat,fallback_lng,limit=12):
    rows=c.execute('SELECT raw,event FROM cycles WHERE station=? ORDER BY ts DESC,id DESC LIMIT ?',(s,limit)).fetchall()[::-1]
    track=[]
    for r in rows:
        raw=json.loads(r['raw']); ev=json.loads(r['event']); gps=raw.get('gps') or {}
        track.append(dict(lat=gps.get('lat',fallback_lat),lng=gps.get('lng',fallback_lng),
                          timestamp=ev['timestamp'],cellsPerMl=ev['cellsPerMl']))
    return track

def forecast(c,s,drivers=None):
    hist=[e for e in history(c,s,72) if e['cellsPerMl'] is not None]
    if not hist: return dict(stationId=s,series=[],modelVersion='Awaiting calibrated history')
    vals=[x['cellsPerMl'] for x in hist]; base=median(vals[-5:]); t=datetime.fromisoformat(hist[-1]['timestamp'])
    d={**DRIVERS,**(drivers or {})}
    # Transparent illustrative scenarios around a persistence baseline.
    change=(d['temperatureC']-22)*.006+(d['solarPar']-620)*.00002+(d['nutrientIndex']-.5)*.08-(d['windSpeedMs']-2)*.003+(d['residenceTimeDays']-3)*.002-(d['turbidityNtu']-4)*.002
    spread=max(1,median(abs(x-base) for x in vals)); points=[]
    for h in range(0,73,6):
        val=max(0,round(base*(1+change*h/72)))
        width=spread*math.sqrt(1+h/12)
        points.append(dict(hourOffset=h,label=f'+{h}h',timestamp=stamp(t+timedelta(hours=h)),
            predictedCellsPerMl=val,lowerBound=max(0,round(val-width)),upperBound=round(val+width),
            ts=stamp(t+timedelta(hours=h)),predicted_cells_ml=val,lower=max(0,round(val-width)),upper=round(val+width),
            riskLevel=risk(val,None,preference(c,'thresholds',DEFAULTS))))
    return dict(stationId=s,stationName=STATIONS[s][0],generatedAt=stamp(now()),modelVersion='Persistence · simulated station history',
        drivers=d,series=points,source='simulated',summary='Median of the last five cycles. Bands show historical variability. Driver changes are illustrative scenarios.')

def save_forecast(c,s):
    result=forecast(c,s)
    c.execute('INSERT OR REPLACE INTO forecasts VALUES (?,?)',(s,json.dumps(result)))
