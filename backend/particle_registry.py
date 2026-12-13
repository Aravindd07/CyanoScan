"""Page and delete registry records independently of the original cycle log."""
import json
import os
from typing import Literal, Annotated
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
import store as st

router = APIRouter()
SORT = {'timestamp':'ts', 'confidence':'confidence', 'deltaBrightnessPct':'brightness',
        'sinkingVelocityUmPerS':'velocity'}
PAUSE = 'pause_demo_cycles'

def initialize():
    # Keep a narrow search index rather than parsing every large JSON document per request.
    keys = ('stationId','timestamp','source','particleClass','speciesGroup','confidence',
            'deltaBrightnessPct','sinkingVelocityUmPerS')
    cols = 'id,cycle,station,ts,source,kind,species,confidence,brightness,velocity'
    def fields(prefix):
        return prefix+'id,'+prefix+'cycle,'+','.join(f"json_extract({prefix}item,'$.{key}')" for key in keys)
    with st.db(True) as c:
        new = not c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='particle_list'").fetchone()
        c.execute("""CREATE TABLE IF NOT EXISTS particle_list (
            seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, cycle TEXT, station TEXT,
            ts TEXT, source TEXT, kind TEXT, species TEXT, confidence REAL, brightness REAL, velocity REAL)""")
        c.execute("CREATE TABLE IF NOT EXISTS registry_lab (cycle TEXT, status TEXT, PRIMARY KEY(cycle,status))")
        c.execute(f"""CREATE TRIGGER IF NOT EXISTS particle_list_insert AFTER INSERT ON particles
            BEGIN INSERT INTO particle_list({cols}) VALUES ({fields('NEW.')}); END""")
        c.execute("""CREATE TRIGGER IF NOT EXISTS particle_list_delete AFTER DELETE ON particles
            BEGIN
              INSERT OR IGNORE INTO registry_lab(cycle,status)
                SELECT OLD.cycle,json_extract(OLD.item,'$.confirmationStatus')
                WHERE json_extract(OLD.item,'$.confirmationStatus') != 'not_required';
              DELETE FROM particle_list WHERE id=OLD.id;
            END""")
        if new:
            c.execute(f"INSERT INTO particle_list({cols}) SELECT {fields('')} FROM particles ORDER BY rowid")
        c.execute('CREATE INDEX IF NOT EXISTS registry_dates ON particle_list(ts,seq)')
        c.execute('CREATE INDEX IF NOT EXISTS registry_stations ON particle_list(station,ts,seq)')
        c.execute('CREATE INDEX IF NOT EXISTS registry_classes ON particle_list(kind,ts,seq)')

def running(c):
    return os.getenv('CYANO_AUTO_DEMO','1')=='1' and not st.preference(c,PAUSE,False)

class DemoState(BaseModel):
    paused: bool

@router.put('/particles/demo')
def demo_state(body: DemoState):
    with st.db(True) as c:
        if os.getenv('CYANO_AUTO_DEMO','1')!='1' and not body.paused:
            raise HTTPException(409, 'Automatic demo cycles are disabled at startup.')
        st.save_pref(c,PAUSE,body.paused)
        return {'running':running(c)}

def filters(station,kind,search,until):
    where=['seq<=?']
    args=[until]
    if station and station!='all':
        where.append('station=?')
        args.append(station)
    else:
        where.append("station!='chamber'")
    if kind and kind!='all':
        where.append('kind=?')
        args.append(kind)
    if search.strip():
        where.append("""(instr(lower(id),lower(?)) OR instr(lower(species),lower(?))
                      OR instr(lower(cycle),lower(?)))""")
        args.extend([search.strip()]*3)
    return ' AND '.join(where),args

@router.get('/particles')
def particles(stationId:str|None=None, kind:Annotated[str|None,Query(alias='class')]=None,
              search:str='', sortBy:Literal['timestamp','confidence','deltaBrightnessPct','sinkingVelocityUmPerS']='timestamp',
              sortDir:Literal['asc','desc']='desc', limit:Annotated[int,Query(ge=1,le=100)]=25,
              offset:Annotated[int,Query(ge=0,le=10**9)]=0, snapshot:Annotated[int|None,Query(ge=0,le=2**53)]=None):
    with st.db() as c:
        c.execute("BEGIN")
        if snapshot is None:
            snapshot=c.execute('SELECT coalesce(max(seq),0) FROM particle_list').fetchone()[0]
        where,args=filters(stationId,kind,search,snapshot)
        total,sim=c.execute(f"""SELECT count(*),coalesce(sum(source='simulated' AND station!='chamber'),0)
                                 FROM particle_list WHERE {where}""",args).fetchone()
        order=SORT[sortBy]
        direction='DESC' if sortDir=='desc' else 'ASC'
        page=c.execute(f"""SELECT id FROM particle_list WHERE {where}
                       ORDER BY {order} {direction}, seq {direction} LIMIT ? OFFSET ?""",[*args,limit,offset]).fetchall()
        items=[json.loads(c.execute('SELECT item FROM particles WHERE id=?',(r[0],)).fetchone()[0]) for r in page]
        return dict(items=items,total=total,simulated=sim,snapshot=snapshot,autoDemo=running(c),
                    demoLocked=os.getenv('CYANO_AUTO_DEMO','1')!='1')

class Removal(BaseModel):
    model_config=ConfigDict(extra='forbid')
    mode:Literal['selected','simulated']
    ids:list[str]=Field(default_factory=list,max_length=100)
    snapshot:int=Field(ge=0,le=2**53)
    expected:int=Field(gt=0)
    stationId:str=Field(max_length=150)
    kind:Literal['all','cyano','non_responsive','uncertain']
    search:str=Field(max_length=250)

@router.delete('/particles')
def remove(body:Removal):
    where,args=filters(body.stationId,body.kind,body.search,body.snapshot)
    where+=" AND station!='chamber'"
    if body.mode=='simulated':
        if body.ids: raise HTTPException(422,'Use one deletion mode.')
        where+=" AND source='simulated'"
    else:
        if not body.ids: raise HTTPException(422,'Select at least one record.')
        where+=' AND id IN ('+','.join('?' for _ in body.ids)+')'
        args.extend(body.ids)
    with st.db(True) as c:
        count=c.execute('SELECT count(*) FROM particle_list WHERE '+where,args).fetchone()[0]
        if count!=body.expected:
            raise HTTPException(409,'The records changed. Refresh the list and confirm again.')
        removed=c.execute('DELETE FROM particles WHERE id IN (SELECT id FROM particle_list WHERE '+where+')',args).rowcount
        if removed!=count: raise HTTPException(409,'Registry changed. Nothing was deleted.')
        return {'deleted':removed}
