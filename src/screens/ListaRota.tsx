
import { useMemo, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { Bar, Field, TopBar, compressImage } from '../components/ui';
import { type Data, go, toast } from '../lib/store';
import { all, patch, save, type Delivery, type Supplier } from '../lib/db';
import { reviewPoints } from '../lib/geoFix';
import { pdfToImages } from '../lib/pdfPages';
import { type Progress, readManifest, type Manifest, type ManifestRow } from '../lib/manifest';
import { Etapas } from '../components/Etapas';
import { addrKey, geocodeParts } from '../lib/geo';
import { canonicalNumber, pinContext } from '../lib/geoSafety';
import { payRate } from '../lib/pay';
import { brl, dayLabel, today } from '../lib/format';
import { useNovo } from '../novo/novo';
import { TrocaModo } from '../novo/Entradas';

type Step = 'fotos' | 'conferir' | 'importar';

export function ListaRota({ data }: { data: Data }) {
  const nova = useNovo();
  const [step, setStep] = useState<Step>('fotos');
  const [pages, setPages] = useState<{ blob: Blob; url: string }[]>([]);
  const [stage, setStage] = useState('');
  const [pct, setPct] = useState(0);
  const [an, setAn] = useState<Progress | null>(null);
  const progress = (p: number, label: string) => { setPct(Math.round(p)); setStage(label); };
  const [man, setMan] = useState<Manifest | null>(null);
  const [skip, setSkip] = useState<Set<number>>(new Set());
  const [date, setDate] = useState(today());
  const [supplierId, setSupplierId] = useState('');
  const [prog, setProg] = useState<{ done: number; total: number; found: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const galRef = useRef<HTMLInputElement>(null);
  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const out: { blob: Blob; url: string }[] = [];
    let room = 10 - pages.length;
    try {
      const list = Array.from(files);
      for (let fi = 0; fi < list.length; fi++) {
        const f = list[fi];
        if (room <= 0) break;
        if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
          progress((fi / list.length) * 100, `Abrindo o PDF ${fi + 1} de ${list.length}…`);
          const imgs = await pdfToImages(f, room, 2000, (i, n) => progress(((fi + i / n) / list.length) * 100, `PDF: página ${i} de ${n} carregada`));
          for (const b of imgs) { out.push({ blob: b, url: URL.createObjectURL(b) }); room--; }
        } else if (f.type.startsWith('image/') || !f.type) {
          progress((fi / list.length) * 100, `Carregando foto ${fi + 1} de ${list.length}…`);
          const b = await compressImage(f, 2000, 0.85); out.push({ blob: b, url: URL.createObjectURL(b) }); room--;
        }
      }
      progress(100, `${out.length} ${out.length === 1 ? 'página carregada' : 'páginas carregadas'}`);
    } catch { toast('Não consegui abrir este arquivo. Tente uma foto ou um print da lista.', 'err'); }
    setTimeout(() => setStage(''), 700);
    if (Array.from(files).length && room <= 0 && out.length) toast('Máximo de 10 páginas por leitura', 'info');
    setPages(p => [...p, ...out]);
  };

  const read = async () => {
    try {
      progress(0, 'A começar a leitura…');
      const m = await readManifest(pages.map(p => p.blob), p => { setAn(p); progress(p.pct, p.label); });
      setStage(''); setAn(null);
      if (!m.rows.length) { toast('Não encontrei entregas nas fotos. Tente fotos mais nítidas, de frente e com boa luz.', 'err'); return; }
      setMan(m);
      if (m.date) setDate(m.date);
      const sup = data.suppliers.find(s => m.carrier && s.name.toLowerCase().includes(m.carrier.toLowerCase().split(' ')[0]));
      setSupplierId(sup?.id || '');
      const known = new Set(data.deliveries.map(d => d.tracking).filter(Boolean));
      setSkip(new Set(m.rows.filter(r => r.tracking && known.has(r.tracking)).map(r => r.n)));
      setStep('conferir');
    } catch { setStage(''); setAn(null); toast('Não consegui ler a lista. Tente de novo.', 'err'); }
  };

  const rows = man?.rows || [];
  const chosen = rows.filter(r => !skip.has(r.n));
  const known = useMemo(() => new Set(data.deliveries.map(d => d.tracking).filter(Boolean)), [data.deliveries]);
  const sameAddr = useMemo(() => { const m = new Map<string, number>(); rows.forEach(r => { const k = (r.street + r.number).toLowerCase(); m.set(k, (m.get(k) || 0) + 1); }); return m; }, [rows]);
  const pay = payRate(date, supplierId || undefined, data).rate;

  const doImport = async () => {
    if (!chosen.length) return;
    setStep('importar');
    let supId = supplierId;
    if (!supId && man?.carrier) {
      const s = await save<Supplier>({ kind: 'supplier', name: man.carrier, pay: data.settings.payDefault, color: '#0057b8' } as any);
      supId = s.id;
    }
    const saved: Delivery[] = [];
    for (const r of chosen) {
      saved.push(await save<Delivery>({
        kind: 'delivery', date, status: 'pendente', customer: r.customer, phone: '', street: r.street, number: r.number, complement: r.complement,
        district: r.district, city: r.city || 'Três Lagoas', cep: '', product: [r.shipper, r.weight ? `${String(r.weight).replace('.', ',')} kg` : ''].filter(Boolean).join(' · '),
        tracking: r.tracking, supplierId: supId || undefined, packages: 1, notes: r.type && r.type !== 'B2C' ? r.type : '',
      } as any));
    }
    // localizar no mapa (mesma morada = uma só consulta)
    const cache = new Map<string, Awaited<ReturnType<typeof geocodeParts>>>();
    let found = 0;
    setProg({ done: 0, total: saved.length, found: 0 });
    for (let i = 0; i < saved.length; i++) {
      const d = saved[i];
      const k = [addrKey(d), canonicalNumber(d.number), pinContext(d)].join('|'); // mesma rua e número noutro bairro é outra morada
      let g = cache.get(k);
      if (g === undefined) {
        g = await geocodeParts({ street: d.street, number: d.number, district: d.district, city: d.city });
        cache.set(k, g);
      }
      if (g) { await patch<Delivery>(d.id, { lat: g.lat, lng: g.lng, geo: g.precision }); found++; }
      setProg({ done: i + 1, total: saved.length, found });
    }
    // confere o dia todo com o cadastro de casas (mesma rua e número em dois sítios, pontos fora da rua…)
    try { await reviewPoints(await all<Delivery>('delivery'), date); } catch { /* */ }
    try { sessionStorage.setItem('b2-auto-opt', date); } catch { /* */ }
    toast(`${saved.length} entregas importadas · ${found} no mapa. Montando a rota…`);
    go('rotas');
  };

  return (
    <>
      <TopBar title={nova ? 'Adicionar' : 'Lista da rota'} backTo="entregas" />
      <div className="page" style={{ maxWidth: 820 }}>
        {step === 'fotos' && (
          <>
            {nova && !stage && <TrocaModo modo="lista" />}
            <div className="card col">
              <div className="row"><span className="badge-ic" style={{ background: 'var(--lime)', color: 'var(--lime-ink)' }}><Icon name="list" /></span>
                <div className="grow"><h3>Lista do dia</h3><p className="small muted">{nova ? 'Fotos, prints ou o PDF que veio no WhatsApp. Até 10 páginas de uma vez.' : 'CAF Consolidada da Total Express, romaneio ou manifesto. Junte todas as páginas (até 10): fotos, prints ou o PDF do WhatsApp. O app lê todas como uma lista só, seguindo a numeração.'}</p></div></div>
              <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={e => { void addFiles(e.target.files); e.target.value = ''; }} />
              <input ref={galRef} type="file" accept="image/*,application/pdf,.pdf" multiple hidden onChange={e => { void addFiles(e.target.files); e.target.value = ''; }} />
              {pages.length > 0 && (
                <div className="hscroll">
                  {pages.map((p, i) => (
                    <div key={i} style={{ position: 'relative', width: 110 }}>
                      <img src={p.url} alt={`Página ${i + 1}`} style={{ width: 110, height: 146, objectFit: 'cover', borderRadius: 12, border: '1px solid var(--line)' }} />
                      <span className="chip lime" style={{ position: 'absolute', left: 6, top: 6 }}>{i + 1}</span>
                      <button className="iconbtn" style={{ position: 'absolute', right: 4, top: 4, width: 30, height: 30 }} aria-label="Tirar página" onClick={() => setPages(pages.filter((_, j) => j !== i))}><Icon name="x" size={14} /></button>
                    </div>
                  ))}
                </div>
              )}
              <div className="row">
                <button className={'btn grow ' + (nova && !pages.length ? 'lime' : 'soft')} disabled={pages.length >= 10 || !!stage} onClick={() => fileRef.current?.click()}><Icon name="camera" size={18} /> {pages.length ? 'Outra foto' : 'Tirar foto'}</button>
                <button className="btn soft grow" disabled={pages.length >= 10 || !!stage} onClick={() => galRef.current?.click()}><Icon name="image" size={18} /> {pages.length ? 'Galeria' : nova ? 'Galeria ou PDF' : 'Galeria / PDF'}</button>
              </div>
              {pages.length > 0 && !stage && <button className="btn lime block lg" onClick={read}><Icon name="scan" size={18} /> {`Ler ${pages.length} ${pages.length === 1 ? 'página' : 'páginas'}`}</button>}
              {stage && an && <Etapas passos={['Preparando as fotos', 'Lendo os endereços', 'Conferindo repetidas']} n={an.fase} pct={pct} fila={an.fila} detalhe={an.fase === 1 ? (an.lidas ? `Já li ${an.lidas} ${an.lidas === 1 ? 'entrega' : 'entregas'}` : 'Procurando rua, número e bairro') : undefined} lento={30} lentoTxt={an.lidas ? `Lista grande demora um pouco mais. Já li ${an.lidas} e continuo.` : 'Foto com muita linha demora um pouco mais. Continuo lendo.'} />}
              {stage && !an && (
                <div className="col" style={{ gap: 6 }} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={stage}>
                  <div className="row between"><span className="small">{stage}</span><b className="num">{pct}%</b></div>
                  <div className="bar" style={{ height: 10 }}><i style={{ width: pct + '%', transition: 'width .4s ease' }} /></div>
                </div>
              )}
            </div>
            {nova ? !pages.length && <ol className="passos3"><li><b>Fotografe</b>Todas as páginas, de frente e com luz.</li><li><b>Confira</b>O app mostra o que leu antes de salvar.</li><li><b>Saia</b>A rota mais curta fica pronta no mapa.</li></ol> : <p className="small muted">O app lê cada linha (rastreio, destinatário, rua, número e bairro), mostra tudo para conferir e depois monta a rota mais curta.</p>}
          </>
        )}

        {step === 'conferir' && man && (
          <>
            <div className="card col">
              <div className="row between">
                <div><h3>{rows.length} entregas encontradas{man.total ? ` de ${man.total}` : ''}</h3>
                  <p className="small muted">{[man.carrier, man.driver, man.source === 'ocr' ? 'lido sem internet, confira com atenção' : ''].filter(Boolean).join(' · ')}</p></div>
                <span className={'chip ' + (man.total && rows.length < man.total ? 'warn' : 'good')}>{chosen.length} a importar</span>
              </div>
              {(() => {
                const ns = rows.map(r => r.n).filter(n => n > 0);
                const max = Math.max(0, ...ns);
                const gaps: number[] = []; for (let i = 1; i <= max; i++) if (!ns.includes(i)) gaps.push(i);
                const fp = man.failedPages || [];
                if (!fp.length && !gaps.length && !(man.total > rows.length)) return null;
                return (
                  <div className="callout warn"><Icon name="alert" /><div className="grow">
                    {fp.length > 0 && <p><b>Não consegui ler a página {fp.join(', ')}.</b> Tire outra foto dela.</p>}
                    {gaps.length > 0 && <p>Faltam as linhas nº {gaps.slice(0, 12).join(', ')}{gaps.length > 12 ? '…' : ''} (podem estar cortadas na foto).</p>}
                    {man.total > rows.length && <p>A lista diz {man.total} e li {rows.length}. Falta alguma página? Os cartões (CARDS) às vezes vêm noutra folha.</p>}
                    <button className="btn soft sm" style={{ marginTop: 8 }} onClick={() => { setMan(null); setStep('fotos'); }}><Icon name="camera" size={16} /> Juntar mais fotos e ler de novo</button>
                  </div></div>
                );
              })()}
              <div className="form-grid">
                <Field className="s3" label="Dia das entregas"><input className="input" type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
                <Field className="s3" label="Fornecedor" hint={`Paga ${brl(pay)} por entrega · total ${brl(pay * chosen.length)}`}>
                  <select className="input" value={supplierId} onChange={e => setSupplierId(e.target.value)}>
                    <option value="">{man.carrier ? `Novo: ${man.carrier}` : `Padrão (${brl(data.settings.payDefault)})`}</option>
                    {data.suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </Field>
              </div>
            </div>
            <div className="card pad0">
              <div className="list">
                {rows.map(r => {
                  const off = skip.has(r.n);
                  const dup = r.tracking && known.has(r.tracking);
                  const same = (sameAddr.get((r.street + r.number).toLowerCase()) || 0) > 1;
                  return (
                    <label key={r.n + r.tracking} className="li" style={{ cursor: 'pointer', opacity: off ? 0.5 : 1 }}>
                      <input type="checkbox" checked={!off} onChange={() => { const n = new Set(skip); off ? n.delete(r.n) : n.add(r.n); setSkip(n); }} style={{ width: 22, height: 22, accentColor: 'var(--brand)', flex: 'none' }} />
                      <span className="seqn" style={{ width: 30, height: 30, fontSize: '.75rem' }}>{r.n}</span>
                      <span className="col grow" style={{ gap: 2, minWidth: 0 }}>
                        <span className="t">{[r.street, r.number].filter(Boolean).join(', ') || '— sem endereço —'}{r.complement ? ` · ${r.complement}` : ''}</span>
                        <span className="s">{[r.district, r.customer, r.tracking].filter(Boolean).join(' · ')}</span>
                        <span className="row" style={{ gap: 6 }}>
                          {dup && <span className="chip warn">já cadastrada</span>}
                          {same && <span className="chip purple">mesmo endereço</span>}
                          {r.type && r.type !== 'B2C' && <span className="chip gray">{r.type}</span>}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
            <div className="row">
              <button className="btn line" onClick={() => setStep('fotos')}><Icon name="left" size={18} /> Fotos</button>
              <button className="btn lime grow lg" disabled={!chosen.length} onClick={doImport}><Icon name="route" size={18} /> Importar {chosen.length}{date === today() ? '' : ` · ${dayLabel(date)}`}</button>
            </div>
          </>
        )}

        {step === 'importar' && (
          <div className="card col" style={{ alignItems: 'center', textAlign: 'center' }}>
            <Etapas passos={['Salvando as entregas', 'Achando cada casa no mapa', 'Conferindo com o cadastro da cidade', 'Montando a rota']} n={!prog ? 0 : prog.done < prog.total ? 1 : 2} pct={prog ? prog.done / Math.max(1, prog.total) * 100 : 0} detalhe={prog && prog.done < prog.total ? `${prog.done} de ${prog.total} · ${prog.found} localizadas` : undefined} lento={45} lentoTxt="Tem bastante endereço para achar. Pode continuar usando o app, eu termino sozinho." />
            <button className="btn ghost sm" onClick={() => go('rotas')}>Continuar em segundo plano</button>
          </div>
        )}
      </div>
    </>
  );
}

export type { ManifestRow };
