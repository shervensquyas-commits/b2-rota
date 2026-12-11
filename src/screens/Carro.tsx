import { useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { Car3D, DAMAGE_HEX, DAMAGE_LABEL } from '../components/Car3D';
import { Confirm, Field, NumInput, Sheet, TopBar } from '../components/ui';
import { type Data, type useRoute as UR, go, toast } from '../lib/store';
import { getSession, patch, remove, save, type Checklist, type Damage, type DamageType, type Vehicle } from '../lib/db';
import { brl, shortDate, today } from '../lib/format';
import { ExpenseSheet } from './Financeiro';

const ITEMS: [string, string][] = [
  ['pneus', 'Pneus calibrados e sem cortes'], ['oleo', 'Nível do óleo'], ['agua', 'Água do radiador'], ['luzes', 'Faróis, setas e luz de freio'],
  ['combustivel', 'Combustível para o dia'], ['documentos', 'Documento do carro e CNH'], ['estepe', 'Estepe, macaco e triângulo'],
  ['celular', 'Telemóvel carregado + carregador'], ['bolsa', 'Sacos, fita e caneta'],
];

export default function Carro({ data, route }: { data: Data; route: ReturnType<typeof UR> }) {
  const v = data.vehicle;
  const [pick, setPick] = useState<{ p: [number, number, number]; n: [number, number, number]; part: string } | null>(null);
  const [sel, setSel] = useState<Damage | null>(null);
  const [svc, setSvc] = useState(false);
  const [exp, setExp] = useState(false);
  const me = getSession()?.name || '';
  const todayCheck = data.checklists.find(c => c.date === today());
  const [items, setItems] = useState<Record<string, boolean>>(todayCheck?.items || {});
  useEffect(() => { setItems(todayCheck?.items || {}); }, [todayCheck?.id]);
  useEffect(() => { if (route.sub === 'checklist') setTimeout(() => document.getElementById('checklist')?.scrollIntoView({ behavior: 'smooth' }), 250); }, [route.sub]);
  const open = data.damages.filter(d => d.status === 'aberto');
  const lastKm = Math.max(v?.odometer || 0, ...data.shifts.map(s => s.kmEnd || s.kmStart || 0));
  const maintExp = data.expenses.filter(e => e.cat === 'manutencao').slice(0, 6);

  const saveChecklist = async (next: Record<string, boolean>) => {
    setItems(next);
    await save<Checklist>({ ...(todayCheck || {}), kind: 'checklist', date: today(), by: me, items: next, note: '' } as any);
  };
  const done = ITEMS.filter(([k]) => items[k]).length;

  return (
    <>
      <TopBar title="Carro" noBack />
      <div className="page" style={{ maxWidth: 1100 }}>
        <div className="card">
          <div className="row">
            <span className="badge-ic" style={{ width: 52, height: 52 }}><Icon name="car" size={26} /></span>
            <div className="grow">
              <h2>{v?.model || 'Carro'}</h2>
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

        <div className="two-col">
          <div className="col">
            <div className="card col">
              <div className="card-h" style={{ marginBottom: 0 }}><h3>Marcar danos</h3><span className="small muted">Arraste para girar · toque para marcar</span></div>
              <Car3D damages={data.damages} selected={sel?.id} onSelect={id => setSel(data.damages.find(d => d.id === id) || null)} onPick={(p, n, part) => setPick({ p, n, part })} />
              <div className="row wrap">{Object.entries(DAMAGE_LABEL).map(([k, l]) => <span key={k} className="chip gray"><i style={{ width: 9, height: 9, borderRadius: 9, background: DAMAGE_HEX[k], display: 'inline-block' }} />{l}</span>)}</div>
            </div>
            <div className="card pad0">
              <div className="card-h" style={{ padding: '14px 16px 0' }}><h3>Problemas e reparos</h3></div>
              {data.damages.length === 0 ? <p className="muted small" style={{ padding: '4px 16px 16px' }}>Tudo em ordem. Toque no carro 3D para registar um pneu furado, arranhão, etc.</p> : (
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
          </div>
          <div className="col">
            <div className="card col" id="checklist">
              <div className="card-h" style={{ marginBottom: 0 }}><h3>Checklist de hoje</h3><span className={'chip ' + (done === ITEMS.length ? 'good' : 'purple')}>{done}/{ITEMS.length}</span></div>
              {ITEMS.map(([k, l]) => (
                <label key={k} className="row" style={{ padding: '6px 0', cursor: 'pointer' }}>
                  <input type="checkbox" checked={!!items[k]} onChange={e => saveChecklist({ ...items, [k]: e.target.checked })} style={{ width: 22, height: 22, accentColor: 'var(--brand)' }} />
                  <span style={{ textDecoration: items[k] ? 'line-through' : 'none', color: items[k] ? 'var(--muted)' : 'inherit' }}>{l}</span>
                </label>
              ))}
              {done === ITEMS.length ? <div className="callout good"><Icon name="checkCircle" /><p><b>Carro pronto!</b> Boas entregas.</p></div>
                : <button className="btn soft sm" onClick={() => saveChecklist(Object.fromEntries(ITEMS.map(([k]) => [k, true])))}>Marcar tudo</button>}
              {data.checklists.filter(c => c.date !== today()).slice(0, 3).map(c => <p key={c.id} className="tiny muted">{shortDate(c.date)} · {c.by} · {Object.values(c.items).filter(Boolean).length}/{ITEMS.length}</p>)}
            </div>
            <div className="card pad0">
              <div className="card-h" style={{ padding: '14px 16px 0' }}><h3>Manutenções</h3><button className="btn ghost sm" onClick={() => setExp(true)}><Icon name="plus" size={16} /> Lançar</button></div>
              {maintExp.length === 0 ? <p className="muted small" style={{ padding: '4px 16px 16px' }}>Óleo, pneus, revisão… lance aqui e sai da reserva de manutenção ({brl(data.settings.maintPerKm)}/km).</p> : (
                <div className="list">{maintExp.map(e => <div key={e.id} className="li"><span className="col grow" style={{ gap: 0 }}><span className="t">{e.note || 'Manutenção'}</span><span className="s">{shortDate(e.date)}</span></span><b className="num">{brl(e.amount)}</b></div>)}</div>
              )}
            </div>
          </div>
        </div>
      </div>
      <DamageSheet pick={pick} damage={sel} onClose={() => { setPick(null); setSel(null); }} />
      <ServiceSheet open={svc} onClose={() => setSvc(false)} v={v} lastKm={lastKm} />
      <ExpenseSheet open={exp} onClose={() => setExp(false)} data={data} preset={{ cat: 'manutencao' }} />
    </>
  );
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
    toast(status === 'resolvido' ? 'Reparo registado ✔' : 'Dano marcado no carro');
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
        <button className="btn lime lg block" onClick={ok}>Guardar</button>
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
        <button className="btn lime lg block" disabled={!v} onClick={async () => { if (v) { await patch<Vehicle>(v.id, { nextServiceKm: km, nextServiceNote: note }); toast('Lembrete de revisão guardado'); } onClose(); }}>Guardar</button>
      </div>
    </Sheet>
  );
}
