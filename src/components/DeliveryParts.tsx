import { textoAviso } from '../lib/recado';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { payRate } from '../lib/pay';
import { Packs } from './Packs';
import { Icon, WhatsIcon } from './Icon';
import { Field, NumInput, Sheet, compressImage } from './ui';
import { AddressSearch } from './AddressSearch';
import { SignaturePad } from './Signature';
import { MapView } from './MapView';
import { addProof, getSession, patch, save, editDeliveryIfCurrent, sessionRev, type Delivery, type LatLng } from '../lib/db';
import { type Data, go, toast } from '../lib/store';
import { readLabel, type LabelFields } from '../lib/label';
import { geocodeParts, viaCep, reverse } from '../lib/geo';
import { CampoDica, useMemoria } from './NaPorta';
import { desfaz } from '../lib/marcar';
import { selectedPinPrecision,pinAddressKey,samePinIdentity } from '../lib/geoSafety';
import { addDays, fmtCep, fmtPhone, onlyDigits, telLink, today, tomorrow, waLink, brl } from '../lib/format';
import { scheduleSync } from '../lib/sync';
import { celebrate, mourn } from './MascotFX';

export function StatusChip({ d }: { d: Delivery }) {
  if (d.status === 'entregue') return <span className="chip good"><Icon name="check" size={12} /> Entregue</span>;
  if (d.returnState === 'devolver') return <span className="chip warn"><Icon name="undo" size={12} /> A devolver</span>;
  if (d.returnState === 'devolvido') return <span className="chip gray"><Icon name="check" size={12} /> Devolvido</span>;
  if (d.status === 'falhou') return <span className="chip bad">Não entregue</span>;
  if (d.rescheduledFrom) return <span className="chip warn">Reagendada</span>;
  return <span className="chip purple">Pendente</span>;
}

/** Morada numa linha: se não couber, corta o nome da rua, nunca o número da casa. */
export function Morada({ d }: { d: Pick<Delivery, 'street' | 'number' | 'complement'> }) {
  const t = addrLine(d as Delivery), n = (d.number || '').trim(), i = n && d.street ? t.indexOf(n, d.street.length) : -1;
  return i < 0 ? <>{t}</> : <span className="mor"><span>{t.slice(0, i).replace(/,\s*$/, '')}</span><i>, {n}</i></span>;
}
export function addrLine(d: Pick<Delivery, 'street' | 'number' | 'complement'>) {
  return [d.street, d.number].filter(Boolean).join(', ') + (d.complement ? ` · ${d.complement}` : '');
}

export const waMessage = (d: Delivery) => textoAviso(d, 'caminho');

export function ContactRow({ d, dark }: { d: Delivery; dark?: boolean }) {
  if (!d.phone) return null;
  const cls = dark ? 'actbtn' : 'btn soft sm';
  return (
    <div className="row wrap">
      <a className={cls} href={telLink(d.phone)}><Icon name="phone" size={18} /> Ligar</a>
      <a className={dark ? 'actbtn wa' : 'btn sm'} style={dark ? undefined : { background: '#25d366', color: '#05391a' }} href={`${waLink(d.phone)}?text=${encodeURIComponent(waMessage(d))}`} target="_blank" rel="noreferrer"><WhatsIcon size={18} /> WhatsApp</a>
      <button type="button" className={cls} onClick={async () => { try { await navigator.clipboard.writeText(onlyDigits(d.phone)); toast('Número copiado'); } catch { toast(fmtPhone(d.phone), 'info'); } }}><Icon name="copy" size={18} /> Copiar</button>
    </div>
  );
}

const EMPTY_FORM = { customer: '', phone: '', street: '', number: '', complement: '', district: '', city: 'Três Lagoas', cep: '', product: '', tracking: '', supplierId: '', packages: 1, notes: '', date: today(), lat: undefined as number | undefined, lng: undefined as number | undefined };

/** No modo "Escrever" o endereço basta: o resto fica guardado até a pessoa querer. */
const Mais = ({ liga, children }: { liga: boolean; children: ReactNode }) => liga ? <details className="mais-dados"><summary>Cliente, telefone, dia e rastreio<Icon name="down" size={18} /></summary>{children}</details> : <>{children}</>;

export function DeliveryForm({ data, initial, autoPhoto, modo, onSaved, onCancel }: { data: Data; initial?: Delivery; autoPhoto?: boolean; modo?: 'etiqueta' | 'escrever'; onSaved: (d: Delivery, another: boolean) => void; onCancel: () => void }) {
  const [f, setF] = useState(() => initial ? { ...EMPTY_FORM, ...initial, supplierId: initial.supplierId || '' } : { ...EMPTY_FORM });
  const original=useRef(initial).current; const formSession=useRef(getSession()).current;
  // morada para a qual o ponto atual foi obtido; se a morada mudar, volta a localizar
  const addrKey = pinAddressKey;
  const geoFor = useRef<string | null>(initial && initial.lat != null ? addrKey(initial) : null);
  const geoKind = useRef<Delivery['geo']>(initial?.geo);
  const [reading, setReading] = useState(''), [naMao, setNaMao] = useState(false);
  const [labelInfo, setLabelInfo] = useState<LabelFields | null>(null);
  const [pick, setPick] = useState(false);const pickSeq=useRef(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);
  const set = (p: Partial<typeof f>) => { setErr(''); setF(x => ({ ...x, ...p })); };

  useEffect(() => { if (autoPhoto) setTimeout(() => fileRef.current?.click(), 300); }, [autoPhoto]);

  const onPhoto = async (file?: File) => {
    if (!file) return;
    try {
      const img = await compressImage(file, 1600, 0.82);
      setReading('Preparando a foto…');
      // código de barras (rastreio) direto da foto quando o navegador suporta
      let barcode = '';
      try {
        const BD = (window as any).BarcodeDetector;
        if (BD) { const bmp = await createImageBitmap(img); const r = await new BD().detect(bmp); barcode = r.find((x: any) => /[A-Z]{2,}\d{6,}|\d{10,}/.test(x.rawValue))?.rawValue || ''; }
      } catch { /* sem suporte */ }
      const L = await readLabel(img, setReading);
      const sup = data.suppliers.find(s => L.supplier && s.name.toLowerCase().includes(L.supplier.toLowerCase().split(' ')[0]));
      setF(x => ({
        ...x, customer: L.customer || x.customer, phone: L.phone || x.phone, street: L.street || x.street, number: L.number || x.number,
        complement: L.complement || x.complement, district: L.district || x.district, city: L.city || x.city, cep: L.cep || x.cep,
        product: L.product || x.product, tracking: L.tracking || barcode || x.tracking, packages: L.packages || x.packages,
        supplierId: sup?.id || x.supplierId, lat: undefined, lng: undefined,
      }));
      setLabelInfo(L);
      setReading('');
      toast(L.source === 'ia' ? 'Etiqueta lida. Confira os campos.' : 'Lida no celular. Confira com atenção.', 'info');
    } catch {
      setReading(''); setNaMao(true);
      toast('Não consegui ler a etiqueta. Preencha à mão.', 'err');
    }
  };

  const fromCep = async () => {
    const c = await viaCep(f.cep);
    if (c) set({ street: f.street || c.street, district: f.district || c.district, city: c.city || f.city });
  };

  const submit = async (another: boolean) => {
    setErr('');
    if(!samePinIdentity(getSession(),formSession))return setErr('Sessão mudou. Feche e abra a entrega novamente.');
    if (!f.street.trim() && !(f.lat != null)) return setErr('Indique a rua (ou marque o ponto no mapa).');
    setBusy(true);
    let lat = f.lat, lng = f.lng, geo = geoKind.current;
    if (lat != null && geoFor.current !== null && geoFor.current !== addrKey(f)) { lat = undefined; lng = undefined; geo = undefined; }
    if (lat == null && navigator.onLine) {
      const g = await geocodeParts({ street: f.street, number: f.number, district: f.district, city: f.city, cep: f.cep,complement:f.complement });
      if (g) { lat = g.lat; lng = g.lng; geo = g.precision; }
    }
    if(!samePinIdentity(getSession(),formSession)){setBusy(false);return setErr('Sessão mudou. Feche e abra a entrega novamente.');}
    const fields = {date: f.date,
      customer: f.customer.trim(), phone: f.phone.trim(), street: f.street.trim(), number: f.number.trim(), complement: f.complement.trim(),
      district: f.district.trim(), city: f.city.trim(), cep: onlyDigits(f.cep), product: f.product.trim(), tracking: f.tracking.trim(),
      supplierId: f.supplierId || undefined, packages: Math.max(1, Math.round(f.packages || 1)), notes: f.notes.trim(), lat, lng, geo: lat != null ? geo : undefined,
    };
    const rec=original?await editDeliveryIfCurrent(original,fields,formSession!):await save<Delivery>({...fields,kind:'delivery',status:'pendente'});
    setBusy(false);
    if(!rec)return setErr('A entrega foi alterada. Feche e abra novamente antes de salvar.');
    if (lat == null) toast(navigator.onLine ? 'Endereço não localizado: marque no mapa depois.' : 'Salva. Localizo o endereço quando houver internet.', 'info');
    if (another) { setF({ ...EMPTY_FORM, date: f.date, supplierId: f.supplierId }); setLabelInfo(null); setNaMao(false); scrollTo({ top: 0 }); }
    onSaved(rec, another);
  };

  const dup = f.tracking && data.deliveries.find(d => d.tracking === f.tracking.trim() && d.id !== initial?.id);
  const rate = payRate(f.date, f.supplierId || undefined, data); const pay = rate.rate;

  return (
    <div className="col" style={{ gap: 14 }}>
      {!initial && !modo && (
        <button type="button" className="card row" style={{ textAlign: 'left', width: '100%', cursor: 'pointer', borderColor: 'var(--lime-600)' }} onClick={() => go('entregas/lista')}>
          <span className="badge-ic" style={{ background: 'var(--brand)', color: '#fff' }}><Icon name="list" /></span>
          <span className="grow"><h3>Ler a lista da rota inteira</h3><span className="small muted">Foto da CAF / romaneio: importa todas as entregas e monta a rota.</span></span>
          <Icon name="right" size={18} />
        </button>
      )}
      {!initial && modo !== 'escrever' && (
        <div className={'card' + (modo && !labelInfo && !naMao ? ' etq' : '')} style={{ background: 'linear-gradient(140deg, var(--brand-50), var(--surface))' }}>
          <div className="row">
            <span className="badge-ic" style={{ background: 'var(--lime)', color: 'var(--lime-ink)' }}><Icon name="scan" /></span>
            <div className="grow"><h3>Fotografar etiqueta</h3><p className="small muted">Shopee, TikTok, Total Express, Amazon… preenche tudo sozinho.</p></div>
          </div>
          <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={e => { void onPhoto(e.target.files?.[0]); e.target.value = ''; }} />
          <input ref={galRef} type="file" accept="image/*" hidden onChange={e => { void onPhoto(e.target.files?.[0]); e.target.value = ''; }} />
          <div className="row wrap" style={{ marginTop: 12 }}>
            <button type="button" className="btn lime grow" disabled={!!reading} onClick={() => fileRef.current?.click()}><Icon name="camera" size={18} /> {reading || 'Tirar foto'}</button>
            {!reading && <button type="button" className="btn soft" onClick={() => galRef.current?.click()}><Icon name="image" size={18} /> Da galeria</button>}
          </div>
          {labelInfo && <p className="small" style={{ marginTop: 8 }}><span className={'chip ' + (labelInfo.confidence === 'alta' ? 'good' : labelInfo.confidence === 'media' ? 'warn' : 'bad')}>Leitura {labelInfo.confidence}</span> {labelInfo.supplier && <> · {labelInfo.supplier}</>}</p>}
        </div>
      )}

      {(modo !== 'etiqueta' || labelInfo || naMao) && <><div className="card col">
        <h3>Endereço</h3>
        <AddressSearch onPick={h => { const next={...f,street:h.street||h.label,number:h.number||f.number,district:h.district||f.district,city:h.city||f.city,cep:h.cep||f.cep}; geoFor.current=addrKey(next);geoKind.current=selectedPinPrecision(h); const canUse=!!h.number||!next.number; set({...next,lat:canUse&&Number.isFinite(h.lat)?h.lat:undefined,lng:canUse&&Number.isFinite(h.lng)?h.lng:undefined}); }} />
        <div className="form-grid">
          <Field className="s4" label="Rua"><input className="input" value={f.street} onChange={e => set({ street: e.target.value, lat: undefined, lng: undefined })} autoComplete="off" /></Field>
          <Field className="s2" label="Número"><input className="input" value={f.number} onChange={e => set({ number: e.target.value, lat: undefined, lng: undefined })} inputMode="text" /></Field>
          <Field className="s3" label="Bairro"><input className="input" value={f.district} onChange={e => set({ district: e.target.value })} /></Field>
          <Field className="s3" label="CEP"><input className="input" value={fmtCep(f.cep)} onChange={e => set({ cep: e.target.value })} onBlur={fromCep} inputMode="numeric" placeholder="79600-000" /></Field>
          <Field className="s3" label="Complemento"><input className="input" value={f.complement} onChange={e => set({ complement: e.target.value })} placeholder="Casa, apto, referência" /></Field>
          <Field className="s3" label="Cidade"><input className="input" value={f.city} onChange={e => set({ city: e.target.value })} /></Field>
        </div>
        <div className="packs-row"><div><b>Quantos pacotes neste endereço?</b><span className="small muted">{rate.x !== 1 ? `${rate.why}: ${brl(pay)} por pacote · ` : 'Cada pacote conta no ganho: '}{brl(pay * Math.max(1, f.packages || 1))}</span></div><Packs value={f.packages || 1} onChange={v => set({ packages: v })} /></div>
        <div className="row wrap">
          {f.lat != null ? <span className={'chip '+(geoKind.current==='manual'||geoKind.current==='num'?'good':'warn')}><Icon name="pin" size={12} /> {geoKind.current==='manual'?'Pino marcado':geoKind.current==='num'?'Número localizado':'Local aproximado: confira'}</span> : <span className="chip warn"><Icon name="pin" size={12} /> Ainda sem ponto no mapa</span>}
          <button type="button" className="btn soft sm" onClick={() => setPick(true)}><Icon name="pin" size={16} /> Marcar no mapa</button>
        </div>
      </div>

      <Mais liga={modo === 'escrever'}><div className="card col">
        <h3>Cliente e pacote</h3>
        <div className="form-grid">
          <Field className="s3" label="Nome do cliente"><input className="input" value={f.customer} onChange={e => set({ customer: e.target.value })} autoComplete="off" /></Field>
          <Field className="s3" label="Telefone"><input className="input" type="tel" value={f.phone} onChange={e => set({ phone: e.target.value })} onBlur={() => set({ phone: fmtPhone(f.phone) })} placeholder="(67) 9 9999-9999" /></Field>
          <Field className="s3" label="Fornecedor" hint={`Paga ${brl(pay)} por pacote`}>
            <select className="input" value={f.supplierId} onChange={e => set({ supplierId: e.target.value })}>
              <option value="">Padrão ({brl(data.settings.payDefault)})</option>
              {data.suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
          <Field className="s3" label="Dia da entrega">
            <div className="row">
              <input className="input" type="date" value={f.date} onChange={e => set({ date: e.target.value })} />
            </div>
          </Field>
          <Field label="Produto"><input className="input" value={f.product} onChange={e => set({ product: e.target.value })} /></Field>
          <Field label="Código de rastreio" hint={dup ? <span className="err">Atenção: este código já está noutra entrega ({dup.date}).</span> : undefined}><input className="input" value={f.tracking} onChange={e => set({ tracking: e.target.value.toUpperCase() })} style={{ fontFamily: 'ui-monospace, monospace' }} /></Field>
          <Field label="Observações"><textarea className="input" value={f.notes} onChange={e => set({ notes: e.target.value })} placeholder="Portão azul, deixar com o vizinho…" /></Field>
        </div>
        <div className="row wrap">
          <button type="button" className={'chip ' + (f.date === today() ? 'lime' : 'gray')} style={{ border: 0 }} onClick={() => set({ date: today() })}>Hoje</button>
          <button type="button" className={'chip ' + (f.date === tomorrow() ? 'lime' : 'gray')} style={{ border: 0 }} onClick={() => set({ date: tomorrow() })}>Amanhã</button>
        </div>
      </div></Mais>

      {err && <p className="err">{err}</p>}
      <div className="col" style={{ gap: 8 }}>
        <div className="row">
          <button type="button" className="btn line" onClick={onCancel}>Cancelar</button>
          <button type="button" className="btn lime grow lg" disabled={busy} onClick={() => submit(false)}><Icon name="check" size={18} /> {busy ? 'Salvando…' : 'Salvar'}</button>
        </div>
        {!initial && <button type="button" className="btn soft block" disabled={busy} onClick={() => submit(true)}><Icon name="plus" size={18} /> {modo === 'etiqueta' ? 'Salvar e ler outra' : 'Salvar e adicionar outra'}</button>}
      </div></>}

      <Sheet open={pick} onClose={() => setPick(false)} title="Toque no mapa onde fica a entrega" wide>
        <MapView className="tall" pins={f.lat != null ? [{ id: 'x', lat: f.lat, lng: f.lng!, label: '•', cls: 'draft' }] : data.settings.base ? [{ id: 'b', ...data.settings.base, label: 'B', cls: 'base' }] : []}
          fitKey={'pick' + pick} pickMode
          onPick={async p => {
            const pickId=++pickSeq.current; geoKind.current = 'manual'; geoFor.current=addrKey(f);
            set({ lat: p.lat, lng: p.lng });
            if (!f.street && navigator.onLine) { const r = await reverse(p); if (r && pickId===pickSeq.current) { const next={...f,street:r.street||'',number:r.number||'',district:r.district||f.district,cep:r.cep?onlyDigits(r.cep):f.cep,lat:p.lat,lng:p.lng};geoFor.current=addrKey(next);set(next); } }
          }} />
        <button className="btn lime block" style={{ marginTop: 12 }} disabled={f.lat == null} onClick={() => setPick(false)}>Confirmar ponto</button>
      </Sheet>
    </div>
  );
}

// ---- marcar entregue -------------------------------------------------
export function DeliverSheet({ d, open, onClose, onDone, pay: payValue, app }: { d: Delivery | null; open: boolean; onClose: () => void; onDone?: () => void; pay?: number; app?: { url: string; name: string } | null }) {
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string>('');
  const [sig, setSig] = useState<string | null>(null);
  const [receiver, setReceiver] = useState('');
  const [packs, setPacks] = useState(1);
  const [mode, setMode] = useState<'nada' | 'foto' | 'assinatura'>('nada');
  const fileRef = useRef<HTMLInputElement>(null), [dica, setDica] = useState<string | null>(null), mem = useMemoria(open ? d : null);
  useEffect(() => { if (open) { setDica(null); setPhoto(null); setPreview(''); setSig(null); setReceiver(''); setMode('nada'); setPacks(Math.max(1, d?.packages || 1)); } }, [open]);
  if (!d) return null;
  const ok = async () => {
    const rev = sessionRev();
    type Proof = LatLng & { acc: number }; let pos = null as Proof | null;
    try { pos = await new Promise<Proof | null>(r => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => r({ lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy) }), () => r(null), { enableHighAccuracy: true, timeout: 3000, maximumAge: 15000 }) : r(null)); } catch { /* */ }
    if (rev !== sessionRev()) return toast('A conta mudou. A entrega não foi marcada.', 'err');
    const proofId = photo ? await addProof(d, photo) : undefined;
    await patch<Delivery>(d.id, { status: 'entregue', packages: packs, doneAt: new Date().toISOString(), doneBy: getSession()?.name, proofId, signature: sig || undefined, receiver: receiver.trim() || undefined, ...(dica != null ? { dica: dica.trim() || undefined } : {}), ...(pos ? { proofLat: pos.lat, proofLng: pos.lng, proofAcc: pos.acc } as any : {}) });
    scheduleSync(300);
    window.dispatchEvent(new CustomEvent('b2-done', { detail: { id: d.id, date: d.date, pos } }));
    celebrate(((payValue ?? 0) / Math.max(1, d.packages || 1)) * packs);
    desfaz(d, 'Entregue');
    if (app) setTimeout(() => toast(`Confirme também no app ${app.name}`, 'info', { label: `Abrir ${app.name}`, run: () => { location.href = app.url; } }), 1800);
    onClose(); onDone?.();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Confirmar entrega">
      <div className="col">
        <p className="muted">{addrLine(d)}{d.customer ? ` · ${d.customer}` : ''}</p>
        <div className="packs-row"><div><b>Quantos pacotes entregou aqui?</b>{payValue ? <span className="small muted">Ganho: {brl((payValue / Math.max(1, d.packages || 1)) * packs)}</span> : null}</div><Packs value={packs} onChange={setPacks} /></div>
        <div className="seg">
          <button className={mode === 'nada' ? 'on' : ''} onClick={() => setMode('nada')}>Sem prova</button>
          <button className={mode === 'foto' ? 'on' : ''} onClick={() => { setMode('foto'); setTimeout(() => fileRef.current?.click(), 50); }}>Foto</button>
          <button className={mode === 'assinatura' ? 'on' : ''} onClick={() => setMode('assinatura')}>Assinatura</button>
        </div>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={async e => { const fl = e.target.files?.[0]; if (fl) { const b = await compressImage(fl, 1200, 0.7); setPhoto(b); setPreview(URL.createObjectURL(b)); } e.target.value = ''; }} />
        {mode === 'foto' && (preview ? <img src={preview} alt="Prova da entrega" style={{ borderRadius: 16, maxHeight: 260, objectFit: 'cover' }} /> : <button className="btn soft" onClick={() => fileRef.current?.click()}><Icon name="camera" size={18} /> Tirar foto</button>)}
        {mode === 'assinatura' && <SignaturePad onChange={setSig} />}
        <Field label="Quem recebeu (opcional)"><input className="input" value={receiver} onChange={e => setReceiver(e.target.value)} placeholder="Próprio, porteiro, vizinha…" /></Field>
        {d.number && <CampoDica valor={dica ?? (d.dica || mem?.dica || '')} muda={setDica} />}
        <button className="btn lime lg block" onClick={ok}><Icon name="check" /> Marcar como entregue</button>
      </div>
    </Sheet>
  );
}

const REASONS = ['Cliente ausente', 'Endereço não encontrado', 'Recusou o pacote', 'Local fechado', 'Área de risco', 'Pacote danificado', 'Outro'];
type FailAction = 'reagendar' | 'devolver' | 'so';
export function FailSheet({ d, open, onClose, onDone }: { d: Delivery | null; open: boolean; onClose: () => void; onDone?: () => void }) {
  const [reason, setReason] = useState(REASONS[0]);
  const [act, setAct] = useState<FailAction>('reagendar');
  const [date, setDate] = useState(tomorrow());
  const [note, setNote] = useState(''), [dica, setDica] = useState<string | null>(null), mem = useMemoria(open ? d : null);
  useEffect(() => { if (open && d) { setDica(null); setReason(REASONS[0]); setAct('reagendar'); setDate(addDays(d.date > today() ? d.date : today(), 1)); setNote(''); } }, [open]);
  // recusa, pacote danificado e área de risco normalmente voltam para a base
  useEffect(() => { if (['Recusou o pacote', 'Pacote danificado', 'Área de risco'].includes(reason)) setAct('devolver'); }, [reason]);
  if (!d) return null;
  const ok = async () => {
    const why = reason + (note.trim() ? `: ${note.trim()}` : '');
    const who = getSession()?.name;
    if (dica != null) await patch<Delivery>(d.id, { dica: dica.trim() || undefined });
    if (act === 'reagendar') await patch<Delivery>(d.id, { status: 'pendente', rescheduledFrom: d.date, date, failReason: why, seq: undefined, trip: undefined });
    else await patch<Delivery>(d.id, { status: 'falhou', failReason: why, doneAt: new Date().toISOString(), doneBy: who, returnState: act === 'devolver' ? 'devolver' : undefined });
    window.dispatchEvent(new CustomEvent('b2-done', { detail: { id: d.id, date: d.date, pos: null } }));
    mourn(act === 'reagendar' ? `Reagendada para ${date.split('-').reverse().slice(0, 2).join('/')}. Bora para a próxima! 💪`
      : act === 'devolver' ? 'Separada para devolver à base. Bora para a próxima! 💪' : 'Marcada como não entregue. Acontece, bora para a próxima! 💪');
    desfaz(d, act === 'reagendar' ? 'Ficou para outro dia' : act === 'devolver' ? 'Separada para devolver' : 'Marcada como não entregue');
    onClose(); onDone?.();
  };
  const opts: { k: FailAction; t: string; s: string; ic: string }[] = [
    { k: 'reagendar', t: 'Tentar outro dia', s: 'Volta para a lista do dia escolhido', ic: 'calendar' },
    { k: 'devolver', t: 'Devolver à base', s: 'Fica na lista de devoluções até entregar o pacote na base', ic: 'undo' },
    { k: 'so', t: 'Só marcar não entregue', s: 'Sem nova tentativa nem devolução', ic: 'x' },
  ];
  return (
    <Sheet open={open} onClose={onClose} title="Não foi possível entregar">
      <div className="col">
        <div className="row wrap">{REASONS.map(r => <button key={r} className={'chip ' + (reason === r ? 'lime' : 'gray')} style={{ padding: '8px 12px', border: 0 }} onClick={() => setReason(r)}>{r}</button>)}</div>
        <Field label="Detalhe (opcional)"><input className="input" value={note} onChange={e => setNote(e.target.value)} /></Field>
        <p className="eyebrow">E agora?</p>
        <div className="col" style={{ gap: 8 }} role="radiogroup">
          {opts.map(o => (
            <button key={o.k} role="radio" aria-checked={act === o.k} className={'pick' + (act === o.k ? ' on' : '')} onClick={() => setAct(o.k)}>
              <span className="badge-ic"><Icon name={o.ic as any} size={18} /></span>
              <span className="grow" style={{ textAlign: 'left' }}><b>{o.t}</b><br /><span className="small muted">{o.s}</span></span>
              <span className="dot" />
            </button>
          ))}
        </div>
        {act === 'reagendar' && <Field label="Nova data"><input className="input" type="date" value={date} min={today()} onChange={e => setDate(e.target.value)} /></Field>}
        {d.number && <CampoDica valor={dica ?? (d.dica || mem?.dica || '')} muda={setDica} />}
        <button className="btn purple lg block" onClick={ok}>{act === 'reagendar' ? 'Reagendar entrega' : act === 'devolver' ? 'Separar para devolução' : 'Marcar não entregue'}</button>
      </div>
    </Sheet>
  );
}

/** Lista de pacotes a devolver na base, com “Devolvi”. */
export function ReturnsSheet({ items, open, onClose }: { items: Delivery[]; open: boolean; onClose: () => void }) {
  const mark = async (ds: Delivery[]) => {
    const now = new Date().toISOString(); const who = getSession()?.name;
    for (const d of ds) await patch<Delivery>(d.id, { returnState: 'devolvido', returnedAt: now, returnedBy: who });
    toast(ds.length > 1 ? `${ds.length} pacotes devolvidos` : 'Pacote devolvido', 'ok');
    if (ds.length === items.length) onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title={`Devoluções · ${items.length}`}>
      <div className="col">
        <p className="small muted">Pacotes que voltam para a base. Entregue-os no balcão e toque em “Devolvi” para fechar.</p>
        <div className="list" style={{ margin: '0 -16px' }}>
          {items.map(d => (
            <div key={d.id} className="li">
              <span className="badge-ic" style={{ background: 'var(--warn-50)', color: 'var(--warn)' }}><Icon name="box" size={18} /></span>
              <span className="grow" style={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}><span className="t">{d.customer || addrLine(d)}</span><span className="s">{[d.tracking, d.failReason].filter(Boolean).join(' · ')}</span></span>
              <button className="btn soft sm" onClick={() => mark([d])}>Devolvi</button>
            </div>
          ))}
        </div>
        {items.length > 1 && <button className="btn lime lg block" onClick={() => mark(items)}><Icon name="check" /> Devolvi todos ({items.length})</button>}
      </div>
    </Sheet>
  );
}
