import { numeros } from '../novo/paradas';
import { mascot } from '../lib/season';
import { ListaRota } from './ListaRota';
import { useEffect, useMemo, useState } from 'react';
import { Packs } from '../components/Packs';
import { Icon } from '../components/Icon';
import { Confirm, Empty, Sheet, TopBar } from '../components/ui';
import { DeliveryForm, DeliverSheet, FailSheet, ReturnsSheet, StatusChip, ContactRow, addrLine, Morada } from '../components/DeliveryParts';
import { confirmApp } from '../lib/appLink';
import { type Data, type useRoute as UR, go, back, toast } from '../lib/store';
import { getSession, patch, remove, save, type Delivery } from '../lib/db';
import { NaPorta } from '../components/NaPorta';
import { brl, dayLabel, today, tomorrow, addDays, fmtPhone, hhmm, shortDate } from '../lib/format';
import { payFor, units } from '../lib/calc';
import { navLinks, geocodeParts } from '../lib/geo';
import { proofUrl } from '../lib/sync';

import { useNovo } from '../novo/novo';
import { Desliza } from '../novo/Desliza';
import { Entradas, TrocaModo } from '../novo/Entradas';
import { NoCarro } from '../novo/Carregar';

export function Entregas({ data, route }: { data: Data; route: ReturnType<typeof UR> }) {
  if (route.sub === 'lista') return <ListaRota data={data} />;
  if (route.sub === 'nova') return <Nova data={data} photo={route.id === 'foto'} />;
  if (route.sub === 'editar' && route.id) return <Editar data={data} id={route.id} />;
  if (route.sub === 'ver' && route.id) return <Detalhe data={data} id={route.id} />;
  return <Lista data={data} openReturns={route.sub === 'devolucoes'} />;
}

function Nova({ data, photo }: { data: Data; photo: boolean }) {
  const nova = useNovo(), modo = photo ? 'etiqueta' as const : 'escrever' as const;
  return (
    <>
      <TopBar title={nova ? 'Adicionar' : 'Nova entrega'} backTo="entregas" />
      <div className="page" style={{ maxWidth: 760 }}>
        {nova && <TrocaModo modo={modo} />}
        <DeliveryForm key={modo} modo={nova ? modo : undefined} data={data} autoPhoto={photo} onCancel={() => back('entregas')} onSaved={(d, another) => { toast('Entrega salva'); if (!another) go('entregas'); }} />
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
        {d ? <DeliveryForm data={data} initial={d} onCancel={() => back()} onSaved={() => { toast('Alterações salvas'); back(); }} /> : <p>Entrega não encontrada.</p>}
      </div>
    </>
  );
}

/** Lista nova: a próxima em destaque, o resto em linhas curtas que deslizam. */
function ListaNova({ list, data, day, q, sim, nao }: { list: Delivery[]; data: Data; day: string; q: string; sim: (d: Delivery) => void; nao: (d: Delivery) => void }) {
  const pend = list.filter(d => d.status === 'pendente'), feitas = list.filter(d => d.status !== 'pendente'), prox = !q && day === today() ? pend[0] : undefined, resto = pend.filter(d => d !== prox), [abre, setAbre] = useState(false);
  const total = feitas.reduce((a, d) => a + (d.status === 'entregue' ? payFor(d, data) : 0), 0), mostra = abre || !pend.length;
  const nos = useMemo(() => new Map([...new Set(pend.map(d => d.date))].flatMap(dia => [...numeros(data.deliveries.filter(d => d.date === dia && d.status === 'pendente'))])), [list, data.deliveries]);
  const nome = (id?: string) => data.suppliers.find(x => x.id === id)?.name;
  const sub = (d: Delivery) => [d.district, d.customer, units(d) > 1 ? `${units(d)} pacotes` : '', q ? shortDate(d.date) : ''].filter(Boolean).join(' · ');
  return (
    <>
      {prox && <Desliza className="eprox" sim={() => sim(prox)} nao={() => nao(prox)}><section aria-label="Próxima entrega">
        <button className="eprox-l" onClick={() => go('entregas/ver/' + prox.id)}><span className="pr-n g">{nos.get(prox.id) || 1}</span><span className="pr-t"><b>{addrLine(prox) ? <Morada d={prox} /> : 'Sem endereço'}</b><span>{[sub(prox), nome(prox.supplierId)].filter(Boolean).join(' · ')}</span></span><b className="num eprox-v">{brl(payFor(prox, data))}</b></button>
        <NoCarro d={prox} />{prox.notes && <p className="eprox-n">{prox.notes}</p>}
        <div className="eprox-b"><button className="btn vidro" onClick={() => nao(prox)}><Icon name="x" size={18} /> Não deu</button><button className="btn lime grow" onClick={() => sim(prox)}><Icon name="check" size={20} /> Entregue</button></div>
      </section></Desliza>}
      {resto.length > 0 && <div className="pr-lista cartao">{resto.map((d, i) => <Desliza key={d.id} sim={() => sim(d)} nao={() => nao(d)}><div className="pr"><button className="pr-toca" onClick={() => go('entregas/ver/' + d.id)}><span className="pr-n">{nos.get(d.id) || i + 1}</span><span className="pr-t"><b>{addrLine(d) ? <Morada d={d} /> : 'Sem endereço'}</b><span>{sub(d)}</span></span>{d.lat == null || d.geo === 'rua' || d.geo === 'cep' ? <span className="pr-av">{d.lat == null ? 'sem mapa' : 'confirmar'}</span> : <b className="pr-h num">{brl(payFor(d, data))}</b>}</button></div></Desliza>)}</div>}
      {(prox || resto.length > 0) && <p className="rn-dica"><Icon name="check" size={15} /> Deslize para a direita: entregue. Para a esquerda: não deu.</p>}
      {feitas.length > 0 && <div className="efeitas"><button aria-expanded={mostra} onClick={() => setAbre(!abre)}><span><b>{feitas.length} {feitas.length === 1 ? 'resolvida' : 'resolvidas'}</b> · {brl(total)}</span><Icon name={mostra ? 'up' : 'down'} size={18} /></button>
        {mostra && <div className="pr-lista cartao">{feitas.map(d => <button key={d.id} className="pr pr-toca" onClick={() => go('entregas/ver/' + d.id)}><span className={'pr-n ' + (d.status === 'entregue' ? 'ok' : 'ruim')}><Icon name={d.status === 'entregue' ? 'check' : 'x'} size={16} /></span><span className="pr-t"><b><Morada d={d} /></b><span>{d.status === 'entregue' ? `Entregue por ${d.doneBy || '—'}` : `${d.failReason || 'Não entregue'}${d.returnState === 'devolver' ? ' · a devolver' : ''}`}</span></span></button>)}</div>}</div>}
    </>
  );
}

function Lista({ data, openReturns }: { data: Data; openReturns?: boolean }) {
  const [day, setDay] = useState(today());
  const [filter, setFilter] = useState<'todas' | 'pendente' | 'entregue' | 'falhou'>('todas');
  const [q, setQ] = useState('');
  const nova = useNovo();
  const [menu, setMenu] = useState(false), [busca, setBusca] = useState(false);
  const [csv, setCsv] = useState(false);
  const [deliver, setDeliver] = useState<Delivery | null>(null);
  const [fail, setFail] = useState<Delivery | null>(null);
  const [rets, setRets] = useState(false);
  const toReturn = useMemo(() => data.deliveries.filter(d => d.returnState === 'devolver'), [data.deliveries]);
  useEffect(() => { if (openReturns && toReturn.length) setRets(true); }, [openReturns]);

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
        <button className="btn lime sm nova-b" aria-label="Nova entrega" onClick={() => go('entregas/nova')}><Icon name="plus" size={18} /> <span>Nova</span></button>
      </>} />
      <div className="page">
        <div className={nova ? 'dias' : undefined}><div className="hscroll noscroll">
          {days.map(d => <button key={d} className={'chip ' + (d === day ? 'lime' : 'gray')} style={{ padding: '10px 14px', border: 0, fontSize: '.85rem' }} onClick={() => setDay(d)}>{dayLabel(d)} · {data.deliveries.filter(x => x.date === d).length}</button>)}
          <label className="chip gray" style={{ padding: '6px 10px' }}><Icon name="calendar" size={14} /><input type="date" value={day} onChange={e => e.target.value && setDay(e.target.value)} style={{ border: 0, background: 'transparent', font: 'inherit', width: 120 }} aria-label="Escolher dia" /></label>
        </div>{nova && <button className="iconbtn" aria-label={busca ? 'Fechar a busca' : 'Buscar entrega'} aria-expanded={busca} onClick={() => { setBusca(!busca); setQ(''); }}><Icon name={busca ? 'x' : 'search'} size={20} /></button>}</div>
        {(!nova || busca) && <div className="input-wrap"><Icon name="search" size={18} /><input className="input" autoFocus={nova} placeholder="Buscar nome, rua ou rastreio" value={q} onChange={e => setQ(e.target.value)} /></div>}
        {toReturn.length > 0 && (
          <button className="callout warn returns" onClick={() => setRets(true)}>
            <Icon name="undo" />
            <span className="grow"><b>{toReturn.length} {toReturn.length === 1 ? 'pacote' : 'pacotes'} para devolver à base</b><br /><span className="small">Toque para ver e marcar como devolvidos</span></span>
            <Icon name="right" size={18} />
          </button>
        )}
        {(!nova || (counts.todas > 0 && !q)) && <div className="seg dl-filter">
          {(['todas', 'pendente', 'entregue', 'falhou'] as const).map(k => <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{{ todas: 'Todas', pendente: 'Faltam', entregue: 'Feitas', falhou: nova ? 'Não deu' : 'Falharam' }[k]}<span className="cnt">{counts[k]}</span></button>)}
        </div>}

        {list.length === 0 ? (
          q ? <p className="muted">Nada encontrado para “{q}”.</p> :
            nova ? (counts.todas ? <p className="muted">Nenhuma entrega aqui.</p> : <section className="evazio"><img src={mascot()} alt="" /><h2>Nada {dayLabel(day).toLowerCase() === 'hoje' ? 'para hoje' : 'neste dia'} ainda</h2><p>Como você quer adicionar?</p><Entradas /></section>) :
            <Empty title={`Sem entregas ${dayLabel(day).toLowerCase() === 'hoje' ? 'para hoje' : 'neste dia'}`} text="Adicione pela foto da etiqueta, pelo endereço ou importe uma lista."
              action={<div className="row wrap"><button className="btn lime sm" onClick={() => go('entregas/lista')}><Icon name="list" size={16} /> Lista da rota</button><button className="btn soft sm" onClick={() => go('entregas/nova/foto')}><Icon name="camera" size={16} /> Foto da etiqueta</button><button className="btn soft sm" onClick={() => go('entregas/nova')}>Escrever</button></div>} />
        ) : nova ? <ListaNova list={list} data={data} day={day} q={q.trim()} sim={setDeliver} nao={setFail} /> : (
          <div className="card pad0">
            <div className="list">
              {list.map((d, i) => (
                <div key={d.id} className={'dl-item' + (d.status !== 'pendente' ? ' is-done' : '')} onClick={() => go('entregas/ver/' + d.id)}>
                  <span className={'seqn ' + (d.status === 'entregue' ? 'done' : d.status === 'falhou' ? 'fail' : '')}>{d.status === 'entregue' ? <Icon name="check" size={16} /> : d.seq != null ? d.seq + 1 : i + 1}</span>
                  <div className="dl-main">
                    <div className="dl-top">
                      <span className="dl-addr">{addrLine(d) || 'Sem endereço'}</span>
                      <b className="num dl-pay">{brl(payFor(d, data))}</b>
                    </div>
                    <span className="dl-sub">{[d.district, d.customer, q ? shortDate(d.date) : ''].filter(Boolean).join(' · ')}</span>
                    <div className="dl-tags">
                      <StatusChip d={d} />
                      <Packs small value={units(d)} onChange={n => void patch<Delivery>(d.id, { packages: n })} />
                      {sup(d.supplierId) && <span className="chip gray">{sup(d.supplierId)!.name}</span>}
                      {d.lat == null && <span className="chip warn">sem mapa</span>}
                      {d.lat != null && (d.geo === 'rua' || d.geo === 'cep') && <span className="chip gray" title="Ponto no meio da rua: confira no mapa">local aprox.</span>}
                      {d.lat != null && d.geo === 'interp' && <span className="chip gray" title="Posição calculada pelo número da casa">pelo nº</span>}
                    </div>
                    {d.status === 'pendente' && (
                      <div className="dl-actions" onClick={e => e.stopPropagation()}>
                        <button className="btn line sm" aria-label="Não entregue" onClick={() => setFail(d)}><Icon name="x" size={16} /> Não entregue</button>
                        <button className="btn lime sm" aria-label="Entregue" onClick={() => setDeliver(d)}><Icon name="check" size={16} /> Entregue</button>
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
  useEffect(() => {
    let live = true; setProof(null);
    if (d?.proofId) void proofUrl(d.proofId).then(u => { if (live) setProof(u); });
    return () => { live = false; };
  }, [d?.proofId, d?.team_id]);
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
              <h2>{addrLine(d) || 'Sem endereço'}</h2>
              <NaPorta d={d} /><p className="muted">{[d.district, d.city, d.cep && d.cep.replace(/(\d{5})(\d{3})/, '$1-$2')].filter(Boolean).join(' · ')}</p>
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
          <div className="kv"><span>Ganho</span><span>{units(d) > 1 ? `${units(d)} × ${brl(payFor(d, data) / units(d))} = ` : ''}{brl(payFor(d, data))}</span></div>
          {d.product && <div className="kv"><span>Produto</span><span>{d.product}</span></div>}
          <div className="kv"><span>Pacotes</span><Packs small value={units(d)} onChange={n => void patch<Delivery>(d.id, { packages: n })} /></div>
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
            <button className="btn lime grow" onClick={() => setDeliver(true)}><Icon name="check" size={18} /> Entregue</button>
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
    if (all.length < 2) { toast('O arquivo não tem linhas.', 'err'); return; }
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
    setBusy(false); toast(`${rows.length} entregas importadas. Localizando no mapa…`); onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Importar lista (CSV)">
      <div className="col">
        <p className="muted small">Colunas aceitas: nome, telefone, rua, número, complemento, bairro, cep, cidade, produto, rastreio, fornecedor, data. Separador vírgula ou ponto e vírgula.</p>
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
