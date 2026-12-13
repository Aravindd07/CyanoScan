import { useState, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAppStore } from '@/store/useAppStore';
import { useStations } from '@/hooks/useStation';
import { cyanoscanApi } from '@/api/client';
import type { ParticleRecord } from '@/api/contracts';
import { ParticleClassBadge } from '@/components/common/StateFeedback';
import { ParticleDetailDrawer } from '@/components/particles/ParticleDetailDrawer';
import './particle-registry.css';

type PageData = {items: ParticleRecord[]; total: number; simulated: number; snapshot: number; autoDemo: boolean; demoLocked: boolean};
type Action = {mode:'selected'|'simulated'; ids:string[]; expected:number; snapshot:number; stationId:string; kind:string; search:string};

async function registryRequest<T>(suffix:string, options:RequestInit={}):Promise<T> {
  const response=await fetch((useAppStore.getState().apiBaseUrl||'/api/v1')+'/particles'+suffix,{
    headers:{'Content-Type':'application/json'}, ...options,
  });
  const result=await response.json();
  if(!response.ok) throw new Error(typeof result.detail==='string'?result.detail:'Could not update the registry.');
  return result;
}

export function ParticlesPage(){
  const {data:stations=[]}=useStations();
  const client=useQueryClient();
  const drawerId=useAppStore(s=>s.drawerParticleId);
  const setDrawerId=useAppStore(s=>s.setDrawerParticleId);
  const [active,inspect]=useState<ParticleRecord|null>(null);
  const [station,setStation]=useState('all');
  const [kind,setKind]=useState('all');
  const [input,setInput]=useState('');
  const [search,setSearch]=useState('');
  const [sort,setSort]=useState({by:'timestamp',dir:'desc'});
  const [position,move]=useState<{page:number; snapshot?:number}>({page:0});
  const [selected,select]=useState<string[]>([]);
  const [confirm,setConfirm]=useState<Action|null>(null);
  const [message,notify]=useState('');
  const [busy,setBusy]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const size=25;
  const reset=()=>{move({page:0});select([]);};
  useEffect(()=>{
    if(input===search)return;
    const timer=setTimeout(()=>{setSearch(input);move({page:0});select([]);},250);
    return ()=>clearTimeout(timer);
  },[input,search]);
  useEffect(()=>{
    if(!drawerId)return;
    let live=true;
    cyanoscanApi.fetchParticleById(drawerId).then(p=>{if(live)inspect(p);})
      .catch(()=>{if(live)notify('This record is no longer available.');})
      .finally(()=>{if(live)setDrawerId(null);});
    return ()=>{live=false;};
  },[drawerId,setDrawerId]);
  useEffect(()=>{
    if(confirm)dialog.current?.showModal();else dialog.current?.close();
  },[confirm]);

  const params=new URLSearchParams({stationId:station,class:kind,search,sortBy:sort.by,sortDir:sort.dir,
    offset:String(position.page*size),limit:String(size)});
  if(position.snapshot!=null)params.set('snapshot',String(position.snapshot));
  const query=useQuery({
    queryKey:['particles','registry',params.toString()],
    queryFn:({signal})=>registryRequest<PageData>('?'+params,{signal}),
    enabled:!busy && !active && !confirm && !selected.length,
    staleTime:3000, gcTime:30000, retry:1,
  });
  const data=query.data;
  const items=data?.items??[];
  const total=data?.total??0;
  const pages=Math.max(1,Math.ceil(total/size));
  const ready=!!data && input===search && !busy && !query.isError;
  useEffect(()=>{
    if(data && position.page>=pages){select([]);move({page:pages-1,snapshot:data.snapshot});}
  },[data,position.page,pages]);
  const jump=(page:number)=>{select([]);move({page,snapshot:data?.snapshot});};
  function ask(ids:string[]|null){
    if(!data || !ready)return;
    setConfirm({mode:ids?'selected':'simulated',ids:ids??[],expected:ids?.length??data.simulated,
      snapshot:data.snapshot,stationId:station,kind,search});
  }
  async function change(action:Action|null){
    if(busy || !data)return;
    setBusy(true);notify('');
    try{
      if(action){
        const {deleted}=await registryRequest<{deleted:number}>('',{method:'DELETE',body:JSON.stringify(action)});
        notify('Deleted '+deleted+' record'+(deleted===1?'':'s')+'.');
        select([]);move({page:position.page,snapshot:position.page?data.snapshot:undefined});
        for(const k of ['global-search','dashboard','reports','particle'])void client.invalidateQueries({queryKey:[k]});
      }else{
        const {running}=await registryRequest<{running:boolean}>('/demo',{method:'PUT',body:JSON.stringify({paused:data.autoDemo})});
        notify(running?'Automatic demo cycles resumed.':'Automatic demo cycles paused for all stations. Manual scans still work.');
        select([]);
      }
    }catch(error){notify(error instanceof Error?error.message:'Update failed.');select([]);}
    finally{
      setConfirm(null);setBusy(false);
      void client.invalidateQueries({queryKey:['particles']});
    }
  }
  function heading(key:string,label:string){
    const dir=sort.by===key?sort.dir:'';
    return <th aria-sort={dir==='asc'?'ascending':dir==='desc'?'descending':'none'}>
      <button className="pr-sort" onClick={()=>{reset();setSort({by:key,dir:dir==='desc'?'asc':'desc'});}}>
        {label} {dir==='asc'?'↑':dir==='desc'?'↓':'↕'}
      </button></th>;
  }
  const metric=(n:number|null,unit:string)=>n==null?'—':n.toFixed(1)+unit;
  const paging=<div className="pr-paging">
    <button disabled={!ready||!position.page} onClick={()=>jump(position.page-1)}>Previous</button>
    <span>Page {position.page+1} of {pages.toLocaleString()}</span>
    <button disabled={!ready||position.page+1>=pages} onClick={()=>jump(position.page+1)}>Next</button>
  </div>;
  return <section className="pr-registry">
    <header className="pr-line">
      <div><h1>Particle Classification Registry</h1>
        <p>{data?total.toLocaleString()+' matching records':'Station records'} · 25 per page</p></div>
      <div className="pr-actions">
        <button disabled={busy} onClick={()=>{reset();notify('');void client.invalidateQueries({queryKey:['particles']});}}>Refresh</button>
        <button disabled={!ready||data?.demoLocked} onClick={()=>void change(null)} title="Controls automatic cycles for all demo stations">
          {data?.demoLocked?'Auto demo disabled':data?.autoDemo?'Pause auto demo':'Resume auto demo'}</button>
      </div>
    </header>
    <div className="pr-panel">
      <div className="pr-filters">
        <input aria-label="Filter particles" type="search" value={input} maxLength={250}
          placeholder="Search particle ID, cycle or group" onChange={e=>setInput(e.target.value)}/>
        <select value={station} aria-label="Filter by station" onChange={e=>{reset();setStation(e.target.value);}}>
          <option value="all">All stations</option>{stations.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select value={kind} aria-label="Filter by particle class" onChange={e=>{reset();setKind(e.target.value);}}>
          <option value="all">All classifications</option><option value="cyano">Cyano</option>
          <option value="non_responsive">Non-responsive</option><option value="uncertain">Uncertain</option>
        </select>
      </div>
      <div className="pr-line pr-bar">
        <div className="pr-actions">
          <button className="pr-danger" disabled={!ready||!selected.length} onClick={()=>ask(selected)}>Delete selected{selected.length?' ('+selected.length+')':''}</button>
          <button className="pr-danger" disabled={!ready||!data?.simulated} onClick={()=>ask(null)}>Clear simulated{data?.simulated?' ('+data.simulated.toLocaleString()+')':''}</button>
        </div>
        {paging}
      </div>
      {message&&<div role="status" className="pr-message">{message} <button onClick={()=>notify('')}>Dismiss</button></div>}
      {query.isError?<p role="alert">Unable to load the registry. <button onClick={()=>void query.refetch()}>Retry</button></p>:
        query.isPending?<p>Loading particles…</p>:!items.length?
        <p>No matching particles. <button onClick={()=>{reset();setInput('');setSearch('');setStation('all');setKind('all');}}>Reset filters</button></p>:
        <div className="pr-scroll"><table>
        <thead><tr><th><input type="checkbox" aria-label="Select this page"
          checked={selected.length===items.length} ref={el=>{if(el)el.indeterminate=!!selected.length&&selected.length<items.length;}}
          onChange={e=>select(e.target.checked?items.map(p=>p.id):[])}/></th>
          <th>Particle / cycle</th><th>Class</th><th>Group</th>
          {heading('confidence','Confidence')}{heading('deltaBrightnessPct','Δ Brightness')}
          {heading('sinkingVelocityUmPerS','Δ Speed')}{heading('timestamp','Captured')}<th>Actions</th></tr></thead>
        <tbody>{items.map(p=><tr key={p.id} data-picked={selected.includes(p.id)} onClick={()=>inspect(p)}>
          <td onClick={e=>e.stopPropagation()}><input type="checkbox" aria-label={'Select '+p.id}
            checked={selected.includes(p.id)} onChange={e=>select(e.target.checked?[...selected,p.id]:selected.filter(id=>id!==p.id))}/></td>
          <td><strong>{p.id}</strong><small>{p.cycleId}</small></td>
          <td><ParticleClassBadge particleClass={p.particleClass}/></td><td>{p.speciesGroup}</td>
          <td>{metric(p.confidence,'%')}</td><td>{metric(p.deltaBrightnessPct,'%')}</td><td>{metric(p.sinkingVelocityUmPerS,' μm/s')}</td>
          <td>{new Date(p.timestamp).toLocaleString()}</td>
          <td onClick={e=>e.stopPropagation()}><div className="pr-actions">
            <button onClick={()=>inspect(p)}>Details</button>
            <button className="pr-danger" aria-label={'Delete '+p.id} disabled={!ready} onClick={()=>ask([p.id])}>Delete</button>
          </div></td>
        </tr>)}</tbody>
      </table></div>}
      {items.length>0&&<div className="pr-line pr-bar"><small>Selections apply to this page only.</small>{paging}</div>}
    </div>
    <dialog ref={dialog} aria-labelledby="pr-title" onCancel={e=>{e.preventDefault();if(!busy)setConfirm(null);}}>
      <h2 id="pr-title">Delete {confirm?.expected.toLocaleString()} {confirm?.mode==='simulated'?'simulated ':''}record{confirm?.expected===1?'':'s'}?</h2>
      <p>{confirm?.mode==='simulated'?'This removes all simulated records matching the current filters across every page.':
        confirm?.expected===1?confirm.ids[0]:'This removes the selected records from the registry.'}</p>
      <p>Cycle summaries and original files stay intact. You cannot undo this action.</p>
      <div className="pr-actions"><button disabled={busy} onClick={()=>setConfirm(null)}>Cancel</button>
        <button className="pr-confirm" disabled={busy||!confirm} onClick={()=>{if(confirm)void change(confirm);}}>{busy?'Deleting…':'Confirm delete'}</button>
      </div>
    </dialog>
    <ParticleDetailDrawer particle={active} open={!!active} onOpenChange={open=>{if(!open)inspect(null);}}/>
  </section>;
}
