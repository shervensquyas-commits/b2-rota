import { useEffect, useRef, useState } from 'react';
import { searchAddress, viaCep, geocodeParts, type AddrHit } from '../lib/geo';
import { Icon } from './Icon';
import { useOnline } from '../lib/store';

export function AddressSearch({ onPick, placeholder = 'Rua, número ou CEP', autoFocus }: { onPick: (h: AddrHit) => void; placeholder?: string; autoFocus?: boolean }) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<AddrHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const online = useOnline();
  const seq = useRef(0);

  useEffect(() => {
    const text = q.trim();
    const my = ++seq.current; // invalidate requests even when query is cleared or connectivity changes
    if (text.length < 3) { setHits([]); setMsg(''); setBusy(false); return; }
    if (!online) { setHits([]);setBusy(false);setMsg('Sem internet: preencha os campos à mão e toque no mapa para marcar o ponto.'); return; }
    const t = setTimeout(async () => {
      setBusy(true); setMsg('');
      try {
        const digits = text.replace(/\D/g, '');
        if (/^\d{5}-?\d{3}$/.test(text) && digits.length === 8) {
          const c = await viaCep(digits);
          if (my !== seq.current) return;
          if (c) {
            const pos = await geocodeParts({ street: c.street, number: '', district: c.district, city: c.city, cep: digits });
            if(my!==seq.current)return;
            setHits([{ label: c.street || c.city, sub: [c.district, c.city, c.uf].filter(Boolean).join(' · '), street: c.street, number: '', district: c.district, city: c.city, cep: digits, precision: 'cep', lat: pos?.lat ?? NaN, lng: pos?.lng ?? NaN }]);
          } else { setHits([]); setMsg('CEP não encontrado.'); }
        } else {
          const r = await searchAddress(text);
          if (my !== seq.current) return;
          setHits(r);
          if (!r.length) setMsg('Nada encontrado. Tente com o bairro, ou marque no mapa.');
        }
      } catch { if (my === seq.current) setMsg('A busca falhou. Tente de novo.'); }
      finally { if (my === seq.current) setBusy(false); }
    }, 380);
    return () => clearTimeout(t);
  }, [q, online]);

  return (
    <div className="col" style={{ gap: 8 }}>
      <div className="input-wrap">
        <Icon name="search" size={18} />
        <input className="input" value={q} onChange={e => setQ(e.target.value)} placeholder={placeholder} autoFocus={autoFocus} aria-label="Buscar endereço" enterKeyHint="search" />
        {busy && <span className="suffix">…</span>}
      </div>
      {msg && <span className="hint">{msg}</span>}
      {hits.length > 0 && (
        <div className="card pad0 flat">
          <div className="list">
            {hits.map((h, i) => (
              <button key={i} className="li" type="button" onClick={() => { onPick(h); setQ(''); setHits([]); }}>
                <span className="badge-ic"><Icon name="pin" size={18} /></span>
                <span className="col grow" style={{ gap: 0 }}>
                  <span className="t">{h.label}</span>
                  <span className="s">{h.sub || h.city} · {h.precision==='num'?'número encontrado':'ponto aproximado; confirme'}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
