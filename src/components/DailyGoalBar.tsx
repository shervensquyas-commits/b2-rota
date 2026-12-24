import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {garageVehicle,type GarageVehicle} from '../lib/garageMetrics';
import type {Data} from '../lib/store';
import {db,getSession} from '../lib/db';
import {useLiveQuery} from 'dexie-react-hooks';
import {today} from '../lib/format';
import {goalSummary,goalEvents,goalKey,scopedGoalRows,type GoalEvent,type GoalRow} from '../lib/goalEvents';
import {Bot} from './Bot';
import './DailyGoalBar.css';
type VisualCtx={selected:GarageVehicle;select:(v:GarageVehicle)=>void;goal:ReturnType<typeof goalSummary>;event:GoalEvent|null;revision:number;local:boolean;ready:boolean};
const Visual=createContext<VisualCtx|null>(null);
export const useGarageVisual=()=>useContext(Visual);
export function GarageVisualProvider({data,scope,children}:{data:Data;scope:string;children:ReactNode}){
 const configured=garageVehicle(data.vehicle),key='b2-visual-car:'+scope;
 const [selected,setSelected]=useState<GarageVehicle>(()=>{try{const v=localStorage.getItem(key);if(v==='car'||v==='van'||v==='moto')return v}catch{}return configured});
 const [event,setEvent]=useState<GoalEvent|null>(null),[revision,setRevision]=useState(0);
 const [day,setDay]=useState(today);useEffect(()=>{const t=setInterval(()=>setDay(today()),30000);return()=>clearInterval(t)},[]);
 const prev=useRef<GoalRow[]|null>(null),prevDay=useRef(day),timer=useRef<ReturnType<typeof setTimeout>>();const eventsKey='b2-goal-events:'+scope+':'+day;
 const identity=getSession(),target=data.settings.goals?.delDay||0,local=identity?.mode==='local';
 // The live read is scoped by current session and exact delivery IDs for today. A single readonly transaction captures record and queue together; no global queue scan.
 const ids=data.deliveries.filter(r=>r.date===day&&!r.deleted&&identity&&r.team_id===identity.teamId&&(identity.mode!=='local'||r.created_by===identity.userId)).map(r=>r.id).sort(),idsKey=JSON.stringify(ids);
 const snapshot=useLiveQuery(async()=>{if(!data.ready||!identity||identity.teamId+':'+identity.userId!==scope||getSession()!==identity)return undefined;const result=await db.transaction('r',db.recs,db.outbox,async()=>{const records=await db.recs.bulkGet(ids);const queue=identity.mode==='cloud'?await db.outbox.bulkGet(ids):[];return scopedGoalRows(records as (import('../lib/goalEvents').ScopedGoalRow|undefined)[],day,identity,new Set(queue.flatMap(q=>q?[q.id]:[])))});if(getSession()!==identity)return undefined;return {scope,day,idsKey,rows:result}},[scope,day,idsKey,data.ready,identity]);
 const ready=!!snapshot&&snapshot.scope===scope&&snapshot.day===day&&snapshot.idsKey===idsKey,rows=ready?snapshot!.rows:[];
 useEffect(()=>{if(prevDay.current!==day){prev.current=null;prevDay.current=day;setEvent(null);clearTimeout(timer.current)}
  if(!ready)return;const old=prev.current;prev.current=rows.map(r=>({...r}));
  let saved:{seen?:string[];celebrated?:boolean}={};try{saved=JSON.parse(sessionStorage.getItem(eventsKey)||'{}')}catch{}
  const seen=new Set<string>(saved.seen||[]);if(!old){for(const r of rows)if((r.status==='entregue'&&!r.pending)||r.status==='falhou')seen.add(goalKey(r));try{sessionStorage.setItem(eventsKey,JSON.stringify({seen:[...seen].slice(-1000),celebrated:!!saved.celebrated}))}catch{}return}
  const r=goalEvents(old,rows,day,seen,!!saved.celebrated,target);
  if(!r.event)return;for(const k of r.keys)seen.add(k);try{sessionStorage.setItem(eventsKey,JSON.stringify({seen:[...seen].slice(-1000),celebrated:r.celebrated}))}catch{}
  setEvent(r.event);setRevision(n=>n+1);clearTimeout(timer.current);timer.current=setTimeout(()=>setEvent(null),850);
 },[ready,snapshot,day,eventsKey,target]);useEffect(()=>()=>clearTimeout(timer.current),[]);
 const select=(v:GarageVehicle)=>{setSelected(v);try{localStorage.setItem(key,v)}catch{}};
 return <Visual.Provider value={{selected,select,goal:goalSummary(rows,day,target),event,revision,local,ready}}>{children}</Visual.Provider>
}
export function DailyGoalBar(){const v=useGarageVisual();if(!v||!v.goal.total)return null;const p=v.goal;return <section className={'daily-goal'+(v.event?' event-'+v.event:'')} aria-label="Pacotes entregues de hoje"><div className="daily-goal-head"><span title={v.local?"Guardado neste aparelho":p.pending?`${p.pending} pacotes aguardam sincronização`:"Pacotes entregues de hoje"}>{v.local?"HOJE · LOCAL":p.pending?`HOJE · ${p.pending} A SINCR.`:"ENTREGAS DE HOJE"}</span><strong>{v.ready?`${p.delivered}/${p.total}`:"—"} pacotes · {Math.round(p.percent)}%</strong></div><div className="daily-goal-track" role="progressbar" aria-valuemin={0} aria-valuemax={p.total||1} aria-valuenow={Math.min(p.delivered,p.total||1)} aria-valuetext={`${p.delivered} pacotes entregues de ${p.total}; ${Math.round(p.percent)}%; ${v.local?"guardados neste aparelho":`${p.confirmed} sincronizados, ${p.pending} a sincronizar`}`} aria-label="Progresso das entregas de hoje"><i style={{width:Math.min(100,p.percent)+'%'}}/><div className="daily-goal-marker" style={{left:Math.min(100,p.percent)+'%'}}><img className="daily-goal-car" src={`/media/garage/${v.selected}-mini.webp`} alt=""/><div className="daily-goal-bot"><Bot head act={v.event==='sad'?'triste':v.event==='celebrate'?'pulo':v.event==='success'?'entrega':'parado'}/></div>{v.event&&<span key={v.revision} className="daily-goal-fx" aria-hidden="true">{v.event==='sad'?'💧':v.event==='celebrate'?'✦★✦':'✦◉'}</span>}</div></div></section>}