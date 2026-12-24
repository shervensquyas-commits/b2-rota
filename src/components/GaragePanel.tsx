import { useCallback, useEffect, useRef, useState } from 'react';
import type { Data } from '../lib/store';
import { brl } from '../lib/format';
import { GARAGE_VEHICLES, garageMetrics, garageVehicle, type GarageVehicle } from '../lib/garageMetrics';
import type { GarageStage, GarageVisualState } from './garageStage';
import { Icon } from './Icon';
import {useGarageVisual} from './DailyGoalBar';
import {GarageChecklistPanel,type CheckEntry} from './GarageChecklistPanel';
import type {InspectZone} from '../lib/garageZone';
import {Bot,type Act} from './Bot';
import './Garage.css';
import './Rua.css';

const suitable=()=>{const n=navigator as Navigator&{deviceMemory?:number};return !(n.deviceMemory&&n.deviceMemory<2)&&!(n.hardwareConcurrency&&n.hardwareConcurrency<3)};
/** O mascote ao lado do veículo: comenta cada item conferido. */
function GarageBot({items,entries}:{items:Record<string,boolean>;entries:CheckEntry[]}){
  const done=entries.filter(x=>items[x.k]),n=done.length,all=n===entries.length;const before=useRef<Set<string>|null>(null);
  const [say,setSay]=useState<string|null>(null);const [play,setPlay]=useState<{act:Act;n:number}>({act:'aceno',n:1});
  useEffect(()=>{const old=before.current;before.current=new Set(done.map(x=>x.k));const fresh=old&&done.find(x=>!old.has(x.k));
    if(old&&!fresh)return;
    setSay(all?'Tudo conferido. Boa rota!':fresh?`${fresh.l}: ok! ${entries.length-n===1?'Falta 1':`Faltam ${entries.length-n}`}.`:n?`Já conferimos ${n} de ${entries.length}.`:'Bora conferir antes de sair? Toque no veículo.');
    setPlay(p=>({act:all?'danca':fresh?(n%2?'pulo':'paz'):'aceno',n:p.n+1}));
    const t=setTimeout(()=>setSay(null),fresh||all?3200:4500);return()=>clearTimeout(t)},[n,all]);
  return <>{say&&<div className="garage-fala" role="status">{say}</div>}<div className="garage-bot"><Bot live play={play}/></div></>;
}
function Progress({label,value,detail,percent,goal}:{label:string;value:string;detail:string;percent:number|null;goal?:boolean}){
  const width=percent==null?0:Math.min(100,Math.max(0,percent));
  return <div className={'garage-metric'+(goal?' garage-goal':'')}><div><span>{label}</span><strong>{value}</strong></div><p>{detail}</p>{percent!=null&&<div className="garage-meter" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={width} aria-valuetext={`${percent}%`}><span style={{width:width+'%'}}/><b>{percent}%</b></div>}</div>;
}
/** Auto-open only while this route is mounted; no history, scoring, location or writes. */
export default function GaragePanel({data,items,entries,onConfirm,onDamage}:{data:Data;items:Record<string,boolean>;entries:CheckEntry[];onConfirm:(key:string)=>void;onDamage:(zone:InspectZone)=>void}){
  const configured=garageVehicle(data.vehicle);
  const visual=useGarageVisual();const [preview,setPreview]=useState<GarageVehicle>(configured);const selected=visual?.selected||preview;
  const setSelected=(id:GarageVehicle)=>{if(visual)visual.select(id);else setPreview(id)};
  const [zone,setZone]=useState<InspectZone|null>(null);const inspectRef=useRef(false);
  const [enabled,setEnabled]=useState(suitable);const [attempt,setAttempt]=useState(0);
  const [state,setState]=useState<GarageVisualState>(enabled?'loading':'unavailable');
  const [economy,setEconomy]=useState(!enabled);
  const [rotate,setRotate]=useState(true);const rotateRef=useRef(true);rotateRef.current=rotate;
  const [calm,setCalm]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(()=>{const q=matchMedia('(prefers-reduced-motion: reduce)');const update=()=>setCalm(q.matches);q.addEventListener('change',update);return()=>q.removeEventListener('change',update)},[]);
  useEffect(()=>{stage.current?.setAutoRotate(rotate&&!inspectRef.current)},[rotate]);
  const host=useRef<HTMLDivElement>(null), stage=useRef<GarageStage|null>(null), selection=useRef(selected);selection.current=selected;
  const onInspect=useCallback((active:boolean)=>{inspectRef.current=active;stage.current?.setAutoRotate(rotateRef.current&&!active)},[]);
  useEffect(()=>{
    if(!enabled)return;
    let alive=true, instance:GarageStage|null=null;
    setState('loading');setEconomy(false);
    void import('./garageStage').then(({createGarageStage})=>{
      if(!alive||!host.current)return;
      try{instance=createGarageStage(host.current,s=>{if(alive)setState(s)},setZone);stage.current=instance;instance.setAutoRotate(rotateRef.current&&!inspectRef.current);void instance.load(selection.current)}catch{if(alive)setState('unavailable')}
    }).catch(()=>{if(alive)setState('unavailable')});
    return()=>{alive=false;instance?.dispose();if(stage.current===instance)stage.current=null};
  },[enabled,attempt]);
  useEffect(()=>{if(stage.current&&enabled&&state!=='unavailable')void stage.current.load(selected)},[selected]);
  const stop=()=>{setEnabled(false);setEconomy(true);setState('unavailable')};
  const retry=()=>{if(enabled)setAttempt(n=>n+1);else setEnabled(true)};
  const m=garageMetrics(data);
  return <section className="garage-ui" aria-label="Garagem 3D e desempenho de hoje">
    <div className="garage-showroom">
      <div className="garage-head"><div><span className="garage-eyebrow">B2 DRIVE · GARAGEM</span><h2>{GARAGE_VEHICLES[selected]}</h2><p>{data.vehicle?.model?`Cadastrado: ${data.vehicle.model}`:'Veículo ilustrativo'}</p></div><button className="garage-quiet" type="button" onClick={enabled&&state!=='unavailable'?stop:retry} aria-label={enabled&&state!=='unavailable'?'Fechar 3D para economizar bateria':'Tentar abrir visualização 3D'}>{enabled&&state!=='unavailable'?'Fechar 3D':'Abrir 3D'}</button></div>
      <div className="garage-viewport" ref={host} data-visual-state={enabled?state:'off'}>
        <GarageBot items={items} entries={entries}/>
        {(!enabled||state!=='ready')&&<div className="garage-fallback" role="status"><img src={`/media/garage/${selected}-mini.webp`} alt="" width={252} height={168} style={{width:'min(70%,252px)',height:'auto'}}/><p>{enabled&&state==='loading'?'Carregando o veículo…':economy?'Toque em Abrir 3D para girar o veículo.':'Não deu para abrir o 3D agora. O checklist funciona normalmente.'}</p></div>}
      </div>
      <div className="garage-controls"><div className="garage-choices" role="group" aria-label="Tipo de veículo ilustrativo">
        {(['car','van','moto'] as const).map((id,i)=><button type="button" key={id} aria-pressed={selected===id} onClick={()=>setSelected(id)}>{['Carro','Van','Moto'][i]}</button>)}
      </div><button type="button" className="garage-quiet" disabled={!enabled||state!=='ready'||calm} aria-pressed={rotate&&!calm} onClick={()=>setRotate(v=>!v)}>{calm?'Movimento reduzido':rotate?'Pausar giro':'Girar devagar'}</button><button type="button" className="garage-quiet" disabled={!enabled||state!=='ready'} onClick={()=>stage.current?.reset()} aria-label="Voltar ao ângulo inicial"><Icon name="refresh" size={17}/> Ângulo</button></div>
      <p className="garage-note">Arraste para girar. Toque numa parte do veículo para conferir o item do checklist.</p>
    </div>
    <div className="garage-right"><GarageChecklistPanel vehicle={selected} items={items} entries={entries} zone={zone} onZone={setZone} onConfirm={onConfirm} onDamage={onDamage} onInspect={onInspect}/><div className="garage-results">
      <div className="garage-head garage-result-head"><div><span className="garage-eyebrow">RESULTADOS DE HOJE</span><h2>Meu desempenho</h2></div><span className="garage-pill">{m.all?`${m.processed}/${m.all} processados`:'Sem entregas hoje'}</span></div>
      <Progress label="Pacotes entregues" value={`${m.delivered}/${m.all}`} detail={`${m.pending} pendentes · ${m.failed} não entregues · ${m.processedPercent==null?'sem dados':m.processedPercent+'% processados'}`} percent={m.deliveredPercent}/>
      <div className="garage-money"><div><span>Receita registrada</span><strong>{brl(m.revenue)}</strong><small>Prevista hoje: {brl(m.expected)}</small></div><div><span>Lucro {m.kmReal?'calculado':'estimado'}</span><strong>{brl(m.profit)}</strong><small>{m.kmReal?'Com km registrado':'Sem km final registrado'}</small></div></div>
      <Progress label="Meta diária de pacotes" value={m.deliveryGoal?`${m.delivered}/${m.deliveryGoal}`:'Não definida'} detail={m.deliveryGoal?(m.delivered>=m.deliveryGoal?'Meta atingida!':'Contagem de entregues, não de paradas.'):'Defina a meta no Perfil.'} percent={m.deliveryGoalPercent} goal/>
      <Progress label="Meta diária de lucro" value={brl(m.profit)} detail={m.profitGoal?`${brl(m.profitGoal)} de meta · ${m.profit>=m.profitGoal?'atingida':'em andamento'}`:'Meta não definida no Perfil.'} percent={m.profitGoalPercent} goal/>
      <p className="garage-note">Dados do app. O lucro usa o cálculo de custos existente, não é confirmação de pagamento.</p>
    </div></div>
  </section>;
}