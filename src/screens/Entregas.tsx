import { ListaRota } from './ListaRota';
import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { Confirm, Empty, Sheet, TopBar } from '../components/ui';
import { DeliveryForm, DeliverSheet, FailSheet, ReturnsSheet, StatusChip, ContactRow, addrLine } from '../components/DeliveryParts';
import { confirmApp } from '../lib/appLink';
import { type Data, type useRoute as UR, go, back, toast } from '../lib/store';
import { getSession, patch, remove, save, type Delivery } from '../lib/db';
import { brl, dayLabel, today, tomorrow, addDays, fmtPhone, hhmm, shortDate } from '../lib/format';
import { payFor } from '../lib/calc';
import { navLinks, geocodeParts } from '../lib/geo';
import { proofUrl } from '../lib/sync';

export function Entregas({ data, route }: { data: Data; route: ReturnType<typeof UR> }) {
  if (route.sub === 'lista') return <ListaRota data={data} />;
  if (route.sub === 'nova') return <Nova data={data} photo={route.id === 'foto'} />;
  if (route.sub === 'editar' && route.id) return <Editar data={data} id={route.id} />;
  if (route.sub === 'ver' && route.id) return <Detalhe data={data} id={route.id} />;
  return <Lista data={data} openReturns={route.sub === 'devolucoes'} />;
}

function Nova({ data, photo }: { data: Data; photo: boolean }) {
  return (
    <>
      <TopBar title="Nova entrega" backTo="entregas" />
      <div className="page" style={{ maxWidth: 760 }}>
        <DeliveryForm data={data} autoPhoto={photo} onCancel={() => back('entregas')} onSaved={(d, another) => { toast('Entrega guardada'); if (!another) go('entregas'); }} />
      </div>
    </>
  );
}

function Editar({ data, id }: { data: Data; id: string }) {
  const d = data.deliveries.find(x => x.id === id);
  return (
    <>
      <TopBar title="Editar entrega" />
      <div className="page" style={{ maxWidth: 760 }}>
        {d ? <DeliveryForm data={data} initial={d} onCancel={() => back()} onSaved={() => { toast('Alterações guardadas'); back(); }} /> : <p>Entrega não encontrada.</p>}
      </div>
    </>
  );
}

function Lista({ data, openReturns }: { data: Data; openReturns?: boolean }) {
  const [day, setDay] = useState(today());
  const [filter, setFilter] = useState<'todas' | 'pendente' | 'entregue' | 'falhou'>('todas');
  const [q, setQ] = useState('');
  const [menu, setMenu] = useState(false);
  const [csv, setCsv] = useState(false);
  const [deliver, setDeliver] = useState<Delivery | null>(null);
  const [fail, setFail] = useState<Delivery | null>(null);
  const [rets, setRets] = useState(false);
  const toReturn = useMemo(() => data.deliveries.filter(d => d.returnState === 'devolver'), [data.deliveries]);
  useEffect(() => { if (openReturns && toReturn.length) setRets(true); }, [openReturns]);

  // geocodifica em segundo plano o que ficou sem ponto (ex.: guardado offline)
  useEffect(() => {
    if (!navigator.onLine) return;
    const missing = data.deliveries.filter(d => d.status === 'pendente' && d.lat == null && d.street).slice(0, 8);
    (async () => {
      for (const d of missing) {
        const g = await geocodeParts(d); // a fila do Nominatim já respeita o limite de 1/s
        if (g) await patch<Delivery>(d.id, { lat: g.lat, lng: g.lng, geo: g.precision });
      }
    })();
  }, [data.deliveries.length]);

  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return data.deliveries
      .filter(d => (t ? true : d.date === day))
      .filter(d => filter === 'todas' || d.status === filter)
      .filter(d => !t || [d.customer, d.street, d.district, d.tracking, d.product, d.phone].join(' ').toLowerCase().includes(t))
      .sort((a, b) => (a.status === 'pendente' ? 0 : 1) - (b.status === 'pendente' ? 0 : 1) || (a.seq ?? 999) - (b.seq ?? 999) || a.updated_at.localeCompare(b.updated_at));
  }, [data.deliveries, day, filter, q]);

  const dayAll = data.deliveries.filter(d => d.date === day);
  const counts = { todas: dayAll.length, pendente: dayAll.filter(d => d.status === 'pendente').length, entregue: dayAll.filter(d => d.status === 'entregue').length, falhou: dayAll.filter(d => d.status === 'falhou').length };
  const days = [addDays(today(), -1), today(), tomorrow(), addDays(today(), 2)];
  const sup = (id?: string) => data.suppliers.find(s => s.id === id);

  return (
    <>
      <TopBar title="Entregas" noBack right={<>
        <button className="iconbtn" aria-label="Mais opções" onClick={() => setMenu(true)}><Icon name="more" /></button>
        <button className="btn lime sm" onClick={() => go('entregas/nova')}><Icon name="plus" size={18} /> Nova</button>
      </>} />
      <div className="page">
        <div className="hscroll">
          {days.map(d => <button key={d} className={'chip ' + (d === day ? 'lime' : 'gray')} style={{ padding: '10px 14px', border: 0, fontSize: '.85rem' }} onClick={() => setDay(d)}>{dayLabel(d)} · {data.deliveries.filter(x => x.date === d).length}</button>)}
          <label className="chip gray" style={{ padding: '6px 10px' }}><Icon name="calendar" size={14} /><input type="date" value={day} onChange={e => e.target.value && setDay(e.target.value)} style={{ border: 0, background: 'transparent', font: 'inherit', width: 120 }} aria-label="Escolher dia" /></label>
        </div>
        <div className="input-wrap"><Icon name="search" size={18} /><input className="input" placeholder="Buscar nome, rua, rastreio… (todas as datas)" value={q} onChange={e => setQ(e.target.value)} /></div>
        {toReturn.length > 0 && (
          <button className="callout warn returns" onClick={() => setRets(true)}>
            <Icon name="undo" />
            <span className="grow"><b>{toReturn.length} {toReturn.length === 1 ? 'pacote' : 'pacotes'} para devolver à base</b><br /><span className="small">Toque para ver e marcar como devolvidos</span></span>
            <Icon name="right" size={18} />
          </button>
        )}
        <div className="seg">
          {(['todas', 'pendente', 'entregue', 'falhou'] as const).map(k => <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{{ todas: 'Todas', pendente: 'Pendentes', entregue: 'Feitas', falhou: 'Falharam' }[k]} {counts[k]}</button>)}
        </div>

        {list.length === 0 ? (
          q ? <p className="muted">Nada encontrado para “{q}”.</p> :
            <Empty title={`Sem entregas ${dayLabel(day).toLowerCase() === 'hoje' ? 'para hoje' : 'neste dia'}`} text="Adicione pela foto da etiqueta, pela morada ou importe uma lista."
              action={<div className="row wrap"><button className="btn lime sm" onClick={() => go('entregas/lista')}><Icon name="list" size={16} /> Lista da rota</button><button className="btn soft sm" onClick={() => go('entregas/nova/foto')}><Icon name="camera" size={16} /> Foto da etiqueta</button><button className="btn soft sm" onClick={() => go('entregas/nova')}>Escrever</button></div>} />
        ) : (
          <div className="card pad0">
            <div className="list">
              {list.map((d, i) => (
                <div key={d.id} className="li" style={{ cursor: 'pointer' }} onClick={() => go('entregas/ver/' + d.id)}>
                  <span className={'seqn ' + (d.status === 'entregue' ? 'done' : d.status === 'falhou' ? 'fail' : '')}>{d.status === 'entregue' ? <Icon name="check" size={16} /> : d.seq != null ? d.seq + 1 : i + 1}</span>
                  <div className="col grow" style={{ gap: 2, minWidth: 0 }}>
                    <span className="t">{addrLine(d) || 'Sem morada'}</span>
                    <span className="s">{[d.district, d.customer, q ? shortDate(d.date) : ''].filter(Boolean).join(' · ')}</span>
                    <div className="row wrap" style={{ gap: 6, marginTop: 2 }}>
                      <StatusChip d={d} />
                      {sup(d.supplierId) && <span className="chip gray">{sup(d.supplierId)!.name}</span>}
                      {d.lat == null && <span className="chip warn">sem mapa</span>}
                      {d.lat != null && (d.geo === 'rua' || d.geo === 'cep') && <span className="chip gray" title="Ponto no meio da rua: confira no mapa">local aprox.</span>}
                      {d.lat != null && d.geo === 'interp' && <span className="chip gray" title="Posição calculada pelo número da casa">pelo nº</span>}
                    </div>
                  </div>
                  <div className="r col" style={{ gap: 6, alignItems: 'flex-end' }}>
                    <b className="num small">{brl(payFor(d, data))}</b>
                    {d.status === 'pendente' && (
                      <div className="row" style={{ gap: 6 }} onClick={e => e.stopPropagation()}>
                        <button className="iconbtn" style={{ width: 38, height: 38 }} aria-label="Não entregue" onClick={() => setFail(d)}><Icon name="x" size={18} /></button>
                        <button className="iconbtn" style={{ width: 38, height: 38, background: 'var(--lime)', color: 'var(--lime-ink)', borderColor: 'transparent' }} aria-label="Entregue" onClick={() => setDeliver(d)}><Icon name="check" size={18} /></button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        {counts.pendente > 1 && day === today() && <button className="btn purple block lg" onClick={() => go('rotas')}><Icon name="route" /> Ver rota otimizada ({counts.pendente})</button>}
      </div>

      <Sheet open={menu} onClose={() => setMenu(false)} title="Entregas">
        <div className="list">
          <button className="li" onClick={() => { setMenu(false); setCsv(true); }}><span className="badge-ic"><Icon name="upload" /></span><span className="t">Importar lista (CSV)</span></button>
          <button className="li" onClick={() => { setMenu(false); exportCsv(data.deliveries.filter(d => d.date === day), data); }}><span className="badge-ic"><Icon name="download" /></span><span className="t">Exportar {dayLabel(day).toLowerCase()} (CSV)</span></button>
          <button className="li" onClick={async () => {
            const pend = data.deliveries.filter(d => d.date < today() && d.status === 'pendente');
            for (const d of pend) await patch<Delivery>(d.id, { date: today(), rescheduledFrom: d.date, seq: undefined });
            setMenu(false); toast(pend.length ? `${pend.length} entrega(s) atrasada(s) trazidas para hoje` : 'Não há pendentes de dias anteriores', 'info');
          }}><span className="badge-ic"><Icon name="undo" /></span><span className="t">Trazer pendentes atrasadas para hoje</span></button>
        </div>
      </Sheet>
      <CsvImport open={csv} onClose={() => setCsv(false)} data={data} day={day} />
      <DeliverSheet d={deliver} app={confirmApp(deliver, data.suppliers)} pay={deliver ? payFor(deliver, data) : 0} open={!!deliver} onClose={() => setDeliver(null)} />
      <FailSheet d={fail} open={!!fail} onClose={() => setFail(null)} />
      <ReturnsSheet items={toReturn} open={rets} onClose={() => setRets(false)} />
    </>
  );
}

function Detalhe({ data, id }: { data: Data; id: string }) {
  const d = data.deliveries.find(x => x.id === id);
  const [deliver, setDeliver] = useState(false);
  const [fail, setFail] = useState(false);
  const [del, setDel] = useState(false);
  const [proof, setProof] = useState<string | null>(null);
  useEffect(() => { if (d?.proofId) proofUrl(d.proofId).then(setProof); }, [d?.proofId]);
  if (!d) return <><TopBar title="Entrega" /><div className="page"><p>Entrega não encontrada (pode ter sido apagada).</p></div></>;
  const sup = data.suppliers.find(s => s.id === d.supplierId);
  const nav = d.lat != null ? navLinks({ lat: d.lat, lng: d.lng! }, undefined, d) : null;
  return (
    <>
      <TopBar title="Detalhe da entrega" right={<button className="iconbtn" aria-label="Editar" onClick={() => go('entregas/editar/' + d.id)}><Icon name="edit" /></button>} />
      <div className="page" style={{ maxWidth: 760 }}>
        <div className="card col">
          <div className="row between"><span className="eyebrow">{d.tracking ? `Rastreio ${d.tracking}` : `Entrega · ${dayLabel(d.date)}`}</span><StatusChip d={d} /></div>
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <span className="badge-ic"><Icon name="pin" /></span>
            <div className="grow">
              <h2>{addrLine(d) || 'Sem morada'}</h2>
              <p className="muted">{[d.district, d.city, d.cep && d.cep.replace(/(\d{5})(\d{3})/, '$1-$2')].filter(Boolean).join(' · ')}</p>
            </div>
          </div>
          {nav && <div className="row"><a className="btn soft grow" href={nav.waze} target="_blank" rel="noreferrer"><Icon name="nav" size={18} /> Waze</a><a className="btn soft grow" href={nav.google} target="_blank" rel="noreferrer"><Icon name="pin" size={18} /> Google Maps</a></div>}
        </div>
        <div className="card col">
          <div className="row"><span className="badge-ic"><Icon name="user" /></span><div className="grow"><p className="eyebrow">Destinatário</p><b>{d.customer || '—'}</b>{d.phone && <p className="muted small num">{fmtPhone(d.phone)}</p>}</div></div>
          <ContactRow d={d} />
        </div>
        <div className="card">
          <div className="kv"><span>Fornecedor</span><span>{sup?.name || 'Padrão'}</span></div>
          <div className="kv"><span>Ganho</span><span>{brl(payFor(d, data))}</span></div>
          {d.product && <div className="kv"><span>Produto</span><span>{d.product}</span></div>}
          <div className="kv"><span>Volumes</span><span>{d.packages || 1}</span></div>
          {d.notes && <div className="kv"><span>Observações</span><span>{d.notes}</span></div>}
          {d.rescheduledFrom && <div className="kv"><span>Reagendada de</span><span>{shortDate(d.rescheduledFrom)}{d.failReason ? ` (${d.failReason})` : ''}</span></div>}
          {d.status !== 'pendente' && <div className="kv"><span>{d.status === 'entregue' ? 'Entregue por' : 'Tentativa por'}</span><span>{d.doneBy || '—'} às {hhmm(d.doneAt)}</span></div>}
          {d.status === 'falhou' && <div className="kv"><span>Motivo</span><span>{d.failReason}</span></div>}
          {d.returnState === 'devolver' && <div className="kv"><span>Devolução</span><span>Falta devolver à base</span></div>}
          {d.returnState === 'devolvido' && <div className="kv"><span>Devolvido</span><span>{d.returnedBy || '—'} · {shortDate((d.returnedAt || '').slice(0, 10))} às {hhmm(d.returnedAt)}</span></div>}
          {d.receiver && <div className="kv"><span>Recebido por</span><span>{d.receiver}</span></div>}
        </div>
        {(proof || d.signature) && (
          <div className="card col"><h3>Prova de entrega</h3>
            {proof && <img src={proof} alt="Foto da entrega" style={{ borderRadius: 14, maxHeight: 320, objectFit: 'cover' }} />}
            {d.signature && <img src={d.signature} alt="Assinatura" style={{ background: '#fff', borderRadius: 12, maxHeight: 140, objectFit: 'contain' }} />}
          </div>
        )}
        {d.status === 'pendente' ? (
          <div className="row">
            <button className="btn line grow" onClick={() => setFail(true)}><Icon name="calendarX" size={18} /> Não entregue</button>
            <button className="btn lime grow lg" onClick={() => setDeliver(true)}><Icon name="check" /> Marcar como entregue</button>
          </div>
        ) : (<>
          {d.returnState === 'devolver' && <button className="btn lime lg" onClick={async () => { await patch<Delivery>(d.id, { returnState: 'devolvido', returnedAt: new Date().toISOString(), returnedBy: getSession()?.name }); toast('Pacote devolvido', 'ok'); }}><Icon name="check" /> Devolvi à base</button>}
          {d.status === 'falhou' && !d.returnState && <button className="btn soft" onClick={async () => { await patch<Delivery>(d.id, { returnState: 'devolver' }); toast('Separado para devolução', 'info'); }}><Icon name="undo" size={18} /> Separar para devolver à base</button>}
          <button className="btn soft" onClick={async () => { await patch<Delivery>(d.id, { status: 'pendente', doneAt: undefined, doneBy: undefined, returnState: undefined, returnedAt: undefined, returnedBy: undefined }); toast('Voltou para pendente', 'info'); }}><Icon name="undo" size={18} /> Desfazer (voltar a pendente)</button>
        </>)}
        {(() => { const ap = confirmApp(d, data.suppliers); return ap ? <a className="btn soft" href={ap.url}><Icon name="check" size={18} /> Abrir app {ap.name}</a> : null; })()}
        <button className="btn danger" onClick={() => setDel(true)}><Icon name="trash" size={18} /> Apagar entrega</button>
      </div>
      <DeliverSheet d={d} app={confirmApp(d, data.suppliers)} pay={payFor(d, data)} open={deliver} onClose={() => setDeliver(false)} />
      <FailSheet d={d} open={fail} onClose={() => setFail(false)} />
      <Confirm open={del} onClose={() => setDel(false)} title="Apagar esta entrega?" text="Sai da lista, da rota e dos ganhos. As duas deixam de a ver." ok="Apagar" danger onOk={async () => { await remove(d.id); toast('Entrega apagada'); back('entregas'); }} />
    </>
  );
}

// ---- CSV ---------------------------------------------------------------
function parseCsv(text: string): string[][] {
  const sep = (text.split('\n')[0].match(/;/g)?.length || 0) > (text.split('\n')[0].match(/,/g)?.length || 0) ? ';' : ',';
  const rows: string[][] = []; let cur: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === sep) { cur.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; cur.push(cell); rows.push(cur); cur = []; cell = ''; }
    else cell += c;
  }
  if (cell || cur.length) { cur.push(cell); rows.push(cur); }
  return rows.filter(r => r.some(x => x.trim()));
}
const COLS: Record<string, string[]> = {
  customer: ['nome', 'cliente', 'destinatario', 'destinatário'], phone: ['telefone', 'fone', 'celular', 'whatsapp'],
  street: ['rua', 'endereco', 'endereço', 'logradouro'], number: ['numero', 'número', 'nº', 'n'], district: ['bairro'],
  cep: ['cep'], city: ['cidade'], product: ['produto', 'item'], tracking: ['rastreio', 'codigo', 'código', 'tracking'],
  supplier: ['fornecedor', 'loja', 'plataforma'], date: ['data', 'dia'], complement: ['complemento'], notes: ['obs', 'observacoes', 'observações'],
};
function CsvImport({ open, onClose, data, day }: { open: boolean; onClose: () => void; data: Data; day: string }) {
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setRows([]); }, [open]);
  const load = async (f?: File) => {
    if (!f) return;
    const all = parseCsv(await f.text());
    if (all.length < 2) { toast('O ficheiro não tem linhas.', 'err'); return; }
    const head = all[0].map(h => h.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''));
    const idx: Record<string, number> = {};
    for (const [k, names] of Object.entries(COLS)) { const i = head.findIndex(h => names.map(n => n.normalize('NFD').replace(/[̀-ͯ]/g, '')).includes(h)); if (i >= 0) idx[k] = i; }
    setRows(all.slice(1).map(r => Object.fromEntries(Object.entries(idx).map(([k, i]) => [k, (r[i] || '').trim()]))).filter(r => r.street || r.cep));
  };
  const go2 = async () => {
    setBusy(true);
    for (const r of rows) {
      const sup = data.suppliers.find(s => r.supplier && s.name.toLowerCase() === r.supplier.toLowerCase());
      let date = day;
      if (r.date) { const m = r.date.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/); if (m) date = `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; else if (/^\d{4}-\d{2}-\d{2}$/.test(r.date)) date = r.date; }
      await save<Delivery>({ kind: 'delivery', date, status: 'pendente', customer: r.customer || '', phone: r.phone || '', street: r.street || '', number: r.number || '', complement: r.complement || '', district: r.district || '', city: r.city || 'Três Lagoas', cep: (r.cep || '').replace(/\D/g, ''), product: r.product || '', tracking: r.tracking || '', supplierId: sup?.id, packages: 1, notes: r.notes || '' } as any);
    }
    setBusy(false); toast(`${rows.length} entregas importadas. A localizar no mapa…`); onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Importar lista (CSV)">
      <div className="col">
        <p className="muted small">Colunas aceites: nome, telefone, rua, número, complemento, bairro, cep, cidade, produto, rastreio, fornecedor, data. Separador vírgula ou ponto e vírgula.</p>
        <input type="file" accept=".csv,text/csv" className="input" onChange={e => load(e.target.files?.[0])} />
        {rows.length > 0 && (
          <>
            <div className="card pad0 flat" style={{ maxHeight: 240, overflow: 'auto' }}>
              <div className="list">{rows.slice(0, 50).map((r, i) => <div key={i} className="li"><span className="t">{[r.street, r.number].filter(Boolean).join(', ')}</span><span className="s r">{r.customer}</span></div>)}</div>
            </div>
            <button className="btn lime block" disabled={busy} onClick={go2}>Importar {rows.length} entregas</button>
          </>
        )}
      </div>
    </Sheet>
  );
}

export function exportCsv(list: Delivery[], data: Data, name = 'entregas') {
  const head = ['data', 'status', 'nome', 'telefone', 'rua', 'numero', 'complemento', 'bairro', 'cep', 'cidade', 'produto', 'rastreio', 'fornecedor', 'valor', 'feita_por', 'hora'];
  const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = list.map(d => [d.date, d.status, d.customer, d.phone, d.street, d.number, d.complement, d.district, d.cep, d.city, d.product, d.tracking, data.suppliers.find(s => s.id === d.supplierId)?.name || '', payFor(d, data).toFixed(2).replace('.', ','), d.doneBy || '', d.doneAt ? hhmm(d.doneAt) : ''].map(esc).join(';'));
  downloadText(`${name}.csv`, '﻿' + head.join(';') + '\n' + lines.join('\n'), 'text/csv');
}
export function downloadText(filename: string, text: string, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
  a.download = filename; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
