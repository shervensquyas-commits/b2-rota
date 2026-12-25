import { lazy, Suspense, useEffect, useState } from 'react';
import {ZONE_LABEL,type InspectZone} from '../lib/garageZone';
import { Icon } from '../components/Icon';
import { Car3D, DAMAGE_HEX, DAMAGE_LABEL, CAR_COLORS, BODY_TYPES, bodyFromModel, type BodyType, type CarFocus } from '../components/Car3D';
import { Confirm, Field, NumInput, Ring, Seg, Sheet, TopBar } from '../components/ui';
import { type Data, type useRoute as UR, go, toast } from '../lib/store';
import { getSession, patch, remove, save, type Checklist, type Damage, type DamageType, type Vehicle } from '../lib/db';
import { brl, shortDate, today } from '../lib/format';
import { ExpenseSheet } from './Financeiro';
import { useGarageVisual } from '../components/DailyGoalBar';
import { useNovo } from '../novo/novo';

const GaragePanel = lazy(() => import('../components/GaragePanel'));
type CarMode = 'garage' | 'checklist' | 'danos';
const carMode = (sub?: string): CarMode => sub === 'danos' ? 'danos' : sub === 'checklist' ? 'checklist' : 'garage';

// checklist visual: cada item aponta a peça no carro 3D
const ITEMS: { k: string; l: string; hint: string; icon: string; focus: CarFocus; color: string }[] = [
  { k: 'oleo', l: 'Óleo', hint: 'Vareta entre o MIN e o MAX, com o motor frio.', icon: 'drop', focus: 'capo', color: '#f5b301' },
  { k: 'agua', l: 'Água', hint: 'Reservatório do radiador no nível, sem vazamento.', icon: 'water', focus: 'capo', color: '#0ea5e9' },
  { k: 'freio', l: 'Fluido de freio', hint: 'Reservatório perto do volante, no nível.', icon: 'disc', focus: 'capo', color: '#a855f7' },
  { k: 'pneus', l: 'Pneus', hint: 'Calibrados (veja a etiqueta na porta do motorista) e sem cortes ou bolhas.', icon: 'tire', focus: 'pneus', color: '#334155' },
  { k: 'luzes', l: 'Luzes', hint: 'Faróis, setas, pisca-alerta e luz de freio.', icon: 'bulb', focus: 'luzes', color: '#eab308' },
  { k: 'combustivel', l: 'Combustível', hint: 'Dá para a rota do dia sem parar?', icon: 'fuel', focus: 'tanque', color: '#16a34a' },
  { k: 'vidros', l: 'Vidros e retrovisores', hint: 'Limpos e bem regulados; limpador a funcionar.', icon: 'eye', focus: 'vidros', color: '#38bdf8' },
  { k: 'estepe', l: 'Estepe e triângulo', hint: 'Estepe cheio, macaco e chave de roda na mala.', icon: 'tire', focus: 'traseira', color: '#64748b' },
  { k: 'documentos', l: 'Documentos', hint: 'CRLV do carro e CNH.', icon: 'file', focus: null, color: '#6b21d6' },
  { k: 'celular', l: 'Celular e carregador', hint: 'Bateria cheia e cabo no carro.', icon: 'phone', focus: null, color: '#ec4899' },
  { k: 'bolsa', l: 'Sacos, fita e caneta', hint: 'Para organizar os pacotes.', icon: 'box', focus: null, color: '#f97316' },
];

export default function Carro({ data, route }: { data: Data; route: ReturnType<typeof UR> }) {
  const v = data.vehicle, nova = useNovo(), qual = (x?: string): CarMode => { const m = carMode(x); return nova && m === 'checklist' ? 'garage' : m; };
  const [mode, setMode] = useState<CarMode>(() => qual(route.sub));
  useEffect(() => { setMode(qual(route.sub)); if (nova && route.sub === 'checklist') setTimeout(() => document.querySelector('.garage-ui .garage-checklist, .garage-ui [class*=check]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 500); }, [route.sub, nova]);
  const [focus, setFocus] = useState<CarFocus>(null);
  const [cur, setCur] = useState<string | null>(null);
  const [damageZone,setDamageZone]=useState<InspectZone|null>(null);
  const [pick, setPick] = useState<{ p: [number, number, number]; n: [number, number, number]; part: string } | null>(null);
  const [sel, setSel] = useState<Damage | null>(null);
  const [svc, setSvc] = useState(false);
  const [exp, setExp] = useState(false);
  const me = getSession()?.name || '';
  const todayCheck = data.checklists.find(c => c.date === today());
  const [items, setItems] = useState<Record<string, boolean>>(todayCheck?.items || {});
  useEffect(() => { setItems(todayCheck?.items || {}); }, [todayCheck?.id]);
  const open = data.damages.filter(d => d.status === 'aberto');
  const lastKm = Math.max(v?.odometer || 0, ...data.shifts.map(s => s.kmEnd || s.kmStart || 0));
  const maintExp = data.expenses.filter(e => e.cat === 'manutencao').slice(0, 6);
  const color = (v as any)?.color || '#b9bcc2';
  const garagem = useGarageVisual();
  const body: BodyType = (v as any)?.body || bodyFromModel(v?.model);

  const saveChecklist = async (next: Record<string, boolean>) => {
    setItems(next);
    await save<Checklist>({ ...(todayCheck || {}), kind: 'checklist', date: today(), by: me, items: next, note: '' } as any);
  };
  const done = ITEMS.filter(({ k }) => items[k]).length;
  const curItem = ITEMS.find(i => i.k === cur);
  const tap = (k: string) => {
    const it = ITEMS.find(i => i.k === k)!;
    setCur(k); setFocus(it.focus);
    if (!items[k]) { void saveChecklist({ ...items, [k]: true }); if (done + 1 === ITEMS.length) toast('Carro pronto! Boas entregas 🚗💨'); }
  };

  return (
    <>
      <TopBar title={mode === 'garage' ? 'Garagem 3D' : mode === 'danos' ? 'Danos do carro' : 'Checklist do carro'} backTo="inicio" />
      <div className="page" style={{ maxWidth: 1100 }}>
        <Seg value={mode} onChange={(m: CarMode) => { setMode(m); setFocus(null); setCur(null); setSel(null); setPick(null); go(m === 'garage' ? 'carro' : 'carro/' + m); }} options={[["garage", nova ? `Veículo ${done}/${ITEMS.length}` : "Garagem 3D"], ...(nova ? [] : [['checklist', `Checklist ${done}/${ITEMS.length}`] as [CarMode, string]]), ['danos', `Danos ${open.length ? `(${open.length})` : ''}`]]} />
        {mode === 'garage' && <Suspense fallback={<div className="card" role="status">Carregando garagem…</div>}><GaragePanel data={data} items={items} entries={ITEMS} onConfirm={tap} onDamage={zone=>{setDamageZone(zone);setMode("danos");go("carro/danos")}}/></Suspense>}
        <div className="card">
          <div className="row">
            <span className="badge-ic" style={{ width: 52, height: 52 }}><Icon name="car" size={26} /></span>
            <div className="grow">
              <h2>{v?.model || 'O meu carro'}</h2>
              <p className="small muted">{[v?.plate, v?.fuel && v.fuel[0].toUpperCase() + v.fuel.slice(1), v?.kmPerL && `${v.kmPerL} km/L`].filter(Boolean).join(' · ')}</p>
            </div>
            <button className="iconbtn" aria-label="Editar carro" onClick={() => go('perfil/carro')}><Icon name="edit" /></button>
          </div>
          <div className="grid g3" style={{ marginTop: 12 }}>
            <div className="stat"><b>{lastKm ? lastKm.toLocaleString('pt-BR') : '—'}</b><span>km atuais</span></div>
            <div className="stat"><b>{v?.nextServiceKm ? v.nextServiceKm.toLocaleString('pt-BR') : '—'}</b><span>próxima revisão</span></div>
            <div className="stat"><b style={{ color: open.length ? 'var(--warn)' : 'var(--good)' }}>{open.length}</b><span>problemas abertos</span></div>
          </div>
          {v?.nextServiceKm && lastKm ? <p className="small" style={{ marginTop: 8, color: v.nextServiceKm - lastKm < 500 ? 'var(--warn)' : 'var(--muted)' }}>{v.nextServiceKm - lastKm > 0 ? `Faltam ${(v.nextServiceKm - lastKm).toLocaleString('pt-BR')} km para ${v.nextServiceNote || 'a revisão'}.` : `${v.nextServiceNote || 'Revisão'} atrasada!`}</p> : null}
          <button className="btn soft sm" style={{ marginTop: 10 }} onClick={() => setSvc(true)}><Icon name="gauge" size={16} /> Definir próxima revisão</button>
        </div>

        {mode !== 'garage' && <div className="two-col">
          <div className="col">
            <div className="card col" style={{ position: 'relative' }}>
              <Car3D body={body} modelo={nova ? garagem?.selected || 'car' : null} damages={mode === 'danos' ? data.damages : []} color={color} focus={mode === 'checklist' ? focus : null} selected={sel?.id}
                onSelect={mode === 'danos' ? (id => setSel(data.damages.find(d => d.id === id) || null)) : undefined}
                onPick={mode === 'danos' ? ((p, n, part) => setPick({ p, n, part })) : undefined} />
              {mode === 'checklist' && curItem && (
                <div className="callout info" style={{ alignItems: 'center' }}>
                  <span className="badge-ic" style={{ background: curItem.color + '22', color: curItem.color }}><CheckIcon name={curItem.icon} /></span>
                  <p className="grow"><b>{curItem.l}:</b> {curItem.hint}</p>
                  <button className="btn ghost sm" onClick={() => { setCur(null); setFocus(null); }}>Ok</button>
                </div>
              )}
              {mode === 'danos' && damageZone && <div className="callout info">Região escolhida: {ZONE_LABEL[damageZone]}. Toque no modelo de danos para posicionar a marcação; confirme em Salvar.</div>}{mode === 'danos' && <div className="row wrap">{Object.entries(DAMAGE_LABEL).map(([k, l]) => <span key={k} className="chip gray"><i style={{ width: 9, height: 9, borderRadius: 9, background: DAMAGE_HEX[k], display: 'inline-block' }} />{l}</span>)}</div>}
              {!nova && <><div className="car-types" role="radiogroup" aria-label="Tipo de carro">
                {BODY_TYPES.map(t => (
                  <button key={t.k} role="radio" aria-checked={body === t.k} className={'car-type' + (body === t.k ? ' on' : '')} title={t.ex}
                    onClick={() => v && patch<Vehicle>(v.id, { body: t.k } as any)}>
                    <CarIcon t={t.k} /><span>{t.l}</span>
                  </button>
                ))}
              </div>
              <div className="row wrap" aria-label="Cor do carro">
                <span className="small muted">Cor:</span>
                {CAR_COLORS.map(c => (
                  <button key={c.hex} title={c.name} aria-label={c.name} onClick={() => v && patch<Vehicle>(v.id, { color: c.hex } as any)}
                    style={{ width: 26, height: 26, borderRadius: 99, background: c.hex, border: color === c.hex ? '3px solid var(--brand)' : '2px solid var(--line)', padding: 0 }} />
                ))}
              </div></>}
            </div>
          </div>
          <div className="col">
            {mode === 'checklist' ? (
              <div className="card col" id="checklist">
                <div className="row">
                  <Ring pct={done / ITEMS.length} label={`${done}/${ITEMS.length}`} size={72} />
                  <div className="grow"><h3>Checklist antes de sair</h3><p className="small muted">Toque em cada item: o carro mostra onde ver e fica marcado.</p></div>
                </div>
                <div className="checkgrid">
                  {ITEMS.map(it => (
                    <button key={it.k} className={'checktile' + (items[it.k] ? ' ok' : '') + (cur === it.k ? ' cur' : '')} onClick={() => tap(it.k)} style={{ ['--c' as any]: it.color }}>
                      <span className="ci"><CheckIcon name={it.icon} /></span>
                      <span className="cl">{it.l}</span>
                      <span className="cm" aria-hidden="true"><Icon name="check" size={14} stroke={3} /></span>
                    </button>
                  ))}
                </div>
                <div className="row">
                  {done < ITEMS.length && <button className="btn soft sm" onClick={() => saveChecklist(Object.fromEntries(ITEMS.map(({ k }) => [k, true])))}>Marcar tudo</button>}
                  {done > 0 && <button className="btn ghost sm" onClick={() => { void saveChecklist({}); setCur(null); setFocus(null); }}>Recomeçar</button>}
                </div>
                {done === ITEMS.length && <div className="callout good"><Icon name="checkCircle" /><p><b>Carro pronto!</b> Boas entregas.</p></div>}
                {data.checklists.filter(c => c.date !== today()).slice(0, 3).map(c => <p key={c.id} className="tiny muted">{shortDate(c.date)} · {c.by} · {Object.values(c.items).filter(Boolean).length}/{ITEMS.length}</p>)}
              </div>
            ) : (
              <div className="card pad0">
                <div className="card-h" style={{ padding: '14px 16px 0' }}><h3>Problemas e reparos</h3><span className="small muted">Toque no carro para marcar</span></div>
                {data.damages.length === 0 ? <p className="muted small" style={{ padding: '4px 16px 16px' }}>Tudo em ordem. Gire o carro e toque no lugar de um pneu furado, arranhão, amassado…</p> : (
                  <div className="list">
                    {[...data.damages].sort((a, b) => (a.status === 'aberto' ? 0 : 1) - (b.status === 'aberto' ? 0 : 1) || b.date.localeCompare(a.date)).map(d => (
                      <button key={d.id} className="li" onClick={() => setSel(d)}>
                        <span className="badge-ic" style={{ background: DAMAGE_HEX[d.type] + '22', color: DAMAGE_HEX[d.type] }}><Icon name="wrench" size={18} /></span>
                        <span className="col grow" style={{ gap: 0 }}><span className="t">{DAMAGE_LABEL[d.type]}{d.note ? ` · ${d.note}` : ''}</span><span className="s">{shortDate(d.date)} · {d.cost ? brl(d.cost) : 'sem custo'}</span></span>
                        <span className={'chip ' + (d.status === 'aberto' ? 'warn' : 'good')}>{d.status === 'aberto' ? 'Aberto' : 'Resolvido'}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            <div className="card pad0">
              <div className="card-h" style={{ padding: '14px 16px 0' }}><h3>Manutenções</h3><button className="btn ghost sm" onClick={() => setExp(true)}><Icon name="plus" size={16} /> Lançar</button></div>
              {maintExp.length === 0 ? <p className="muted small" style={{ padding: '4px 16px 16px' }}>Óleo, pneus, revisão… lance aqui e sai da reserva de manutenção ({brl(data.settings.maintPerKm)}/km).</p> : (
                <div className="list">{maintExp.map(e => <div key={e.id} className="li"><span className="col grow" style={{ gap: 0 }}><span className="t">{e.note || 'Manutenção'}</span><span className="s">{shortDate(e.date)}</span></span><b className="num">{brl(e.amount)}</b></div>)}</div>
              )}
            </div>
          </div>
        </div>}
      </div>
      <DamageSheet pick={pick} damage={sel} onClose={() => { setPick(null); setSel(null); }} />
      <ServiceSheet open={svc} onClose={() => setSvc(false)} v={v} lastKm={lastKm} />
      <ExpenseSheet open={exp} onClose={() => setExp(false)} data={data} preset={{ cat: 'manutencao' }} />
    </>
  );
}

// ícones ilustrados do checklist
function CheckIcon({ name }: { name: string }) {
  const p: Record<string, JSX.Element> = {
    drop: <><path d="M12 3c3 4 6 7.4 6 11a6 6 0 0 1-12 0c0-3.6 3-7 6-11z" fill="currentColor" opacity=".25" /><path d="M12 3c3 4 6 7.4 6 11a6 6 0 0 1-12 0c0-3.6 3-7 6-11z" /><path d="M9 15a3 3 0 0 0 3 3" /></>,
    water: <><rect x="6" y="5" width="12" height="15" rx="3" fill="currentColor" opacity=".2" /><rect x="6" y="5" width="12" height="15" rx="3" /><path d="M6 13c2-1 4 1 6 0s4-1 6 0" /><path d="M10 3h4v2h-4z" /></>,
    disc: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" fill="currentColor" opacity=".3" /><path d="M12 4v3M12 17v3M4 12h3M17 12h3" /></>,
    tire: <><circle cx="12" cy="12" r="9" fill="currentColor" opacity=".18" /><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4" /><path d="M12 3v5M12 16v5M3 12h5M16 12h5" /></>,
    bulb: <><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0 0 12 3z" fill="currentColor" opacity=".2" /><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0 0 12 3z" /></>,
    fuel: <><path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16z" fill="currentColor" opacity=".2" /><path d="M3 21h12M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M4 10h10M14 12h2a2 2 0 0 1 2 2v3a1.5 1.5 0 0 0 3 0V8l-3-3" /></>,
    eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" fill="currentColor" opacity=".15" /><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
    file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" fill="currentColor" opacity=".15" /><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5" /></>,
    phone: <><rect x="7" y="2" width="10" height="20" rx="2" fill="currentColor" opacity=".15" /><rect x="7" y="2" width="10" height="20" rx="2" /><path d="M11 18h2M10 9l2-3v4h2l-2 3" /></>,
    box: <><path d="M21 8 12 3 3 8v8l9 5 9-5z" fill="currentColor" opacity=".15" /><path d="M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8" /></>,
  };
  return <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{p[name] || p.box}</svg>;
}

const TYPES: DamageType[] = ['pneu', 'arranhao', 'amassado', 'vidro', 'farol', 'mecanico', 'outro'];
function DamageSheet({ pick, damage, onClose }: { pick: { p: [number, number, number]; n: [number, number, number]; part: string } | null; damage: Damage | null; onClose: () => void }) {
  const [type, setType] = useState<DamageType>('arranhao');
  const [note, setNote] = useState(''); const [cost, setCost] = useState<number | undefined>(); const [status, setStatus] = useState<'aberto' | 'resolvido'>('aberto');
  const [del, setDel] = useState(false);
  useEffect(() => {
    if (damage) { setType(damage.type); setNote(damage.note); setCost(damage.cost || undefined); setStatus(damage.status); }
    else if (pick) { setType(pick.part === 'pneu' ? 'pneu' : pick.part === 'vidro' ? 'vidro' : pick.part === 'farol' ? 'farol' : 'arranhao'); setNote(''); setCost(undefined); setStatus('aberto'); }
  }, [pick, damage]);
  const ok = async () => {
    if (damage) await patch<Damage>(damage.id, { type, note, cost: cost || 0, status, date: status !== damage.status && status === 'resolvido' ? today() : damage.date });
    else if (pick) await save<Damage>({ kind: 'damage', type, note: note.trim(), cost: cost || 0, status, date: today(), p: pick.p, n: pick.n } as any);
    toast(status === 'resolvido' ? 'Reparo registrado ✔' : 'Dano marcado no carro');
    onClose();
  };
  return (
    <Sheet open={!!pick || !!damage} onClose={onClose} title={damage ? 'Problema no carro' : 'Marcar dano'}>
      <div className="col">
        <div className="row wrap">{TYPES.map(t => <button key={t} className={'chip ' + (type === t ? 'lime' : 'gray')} style={{ padding: '8px 12px', border: 0 }} onClick={() => setType(t)}>{DAMAGE_LABEL[t]}</button>)}</div>
        <Field label="O que aconteceu"><input className="input" value={note} onChange={e => setNote(e.target.value)} placeholder={type === 'pneu' ? 'Furou na Rua…' : 'Descrição'} /></Field>
        <Field label={status === 'resolvido' ? 'Quanto custou' : 'Custo estimado do reparo'}><NumInput value={cost} onChange={setCost} prefix="R$" /></Field>
        <div className="seg"><button className={status === 'aberto' ? 'on' : ''} onClick={() => setStatus('aberto')}>Por resolver</button><button className={status === 'resolvido' ? 'on' : ''} onClick={() => setStatus('resolvido')}>Resolvido</button></div>
        {status === 'resolvido' && <p className="hint">O custo entra no financeiro como manutenção, na data de hoje.</p>}
        <button className="btn lime lg block" onClick={ok}>Salvar</button>
        {damage && <button className="btn danger" onClick={() => setDel(true)}>Apagar marcação</button>}
      </div>
      <Confirm open={del} onClose={() => setDel(false)} title="Apagar esta marcação?" text="Sai do carro 3D e do histórico." ok="Apagar" danger onOk={async () => { if (damage) await remove(damage.id); onClose(); }} />
    </Sheet>
  );
}

function ServiceSheet({ open, onClose, v, lastKm }: { open: boolean; onClose: () => void; v: Vehicle | null; lastKm: number }) {
  const [km, setKm] = useState<number | undefined>(); const [note, setNote] = useState('');
  useEffect(() => { if (open) { setKm(v?.nextServiceKm || (lastKm ? Math.ceil((lastKm + 5000) / 1000) * 1000 : undefined)); setNote(v?.nextServiceNote || 'Troca de óleo'); } }, [open]);
  return (
    <Sheet open={open} onClose={onClose} title="Próxima revisão">
      <div className="col">
        <Field label="Aos quantos km" hint={lastKm ? `Agora: ${lastKm.toLocaleString('pt-BR')} km` : undefined}><NumInput value={km} onChange={setKm} decimals={0} suffix="km" /></Field>
        <Field label="O quê"><input className="input" value={note} onChange={e => setNote(e.target.value)} /></Field>
        <button className="btn lime lg block" disabled={!v} onClick={async () => { if (v) { await patch<Vehicle>(v.id, { nextServiceKm: km, nextServiceNote: note }); toast('Lembrete de revisão salvo'); } onClose(); }}>Salvar</button>
      </div>
    </Sheet>
  );
}

// silhuetas pequenas para escolher o tipo de carro
function CarIcon({ t }: { t: BodyType }) {
  const d: Record<BodyType, string> = {
    hatch: 'M3 17h2a2 2 0 0 0 4 0h6a2 2 0 0 0 4 0h2v-4l-3-1-3-4H8L5 12H3z',
    sedan: 'M2 17h2a2 2 0 0 0 4 0h8a2 2 0 0 0 4 0h2v-3l-4-1-3-4H9l-3 4-4 1z',
    suv: 'M3 17h2a2 2 0 0 0 4 0h6a2 2 0 0 0 4 0h2v-5l-2-1-2-5H6L4 11H3z',
    picape: 'M2 17h2a2 2 0 0 0 4 0h8a2 2 0 0 0 4 0h2v-4h-9V8H8l-3 4H2z',
    furgao: 'M3 17h2a2 2 0 0 0 4 0h6a2 2 0 0 0 4 0h2V6H8L5 11H3z',
  };
  return <svg width="34" height="22" viewBox="0 0 24 20" fill="currentColor" aria-hidden="true"><path d={d[t]} /></svg>;
}
