import { BotTopo } from '../novo/BotTopo';
import { useNovo } from '../novo/novo';
import { mascot } from '../lib/season';
import { useEffect, useRef, useState, type ReactNode, useId, isValidElement, cloneElement } from 'react';
import { Icon } from './Icon';
import { back, photoFor, useToasts } from '../lib/store';
import { getSession } from '../lib/db';

export function TopBar({ title, backTo, right, noBack }: { title: string; backTo?: string; right?: ReactNode; noBack?: boolean }) {
  const nova = useNovo();
  return (
    <header className="topbar">
      {!noBack && (
        <button className="iconbtn ghost" aria-label="Voltar" onClick={() => back(backTo)}>
          <Icon name="left" size={22} />
        </button>
      )}
      <h1>{title}</h1>
      {right}{nova && <BotTopo />}
    </header>
  );
}

export function Sheet({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title?: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', k);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="sheet-back" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} style={wide ? { maxWidth: 860 } : undefined}>
        <div className="grabber" />
        {title && (
          <div className="sheet-h">
            <h2>{title}</h2>
            <button className="iconbtn ghost" aria-label="Fechar" onClick={onClose}><Icon name="x" /></button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  // liga o rótulo ao campo: tocar no nome abre o teclado e o leitor de tela sabe o que é
  const id = useId(), campo = isValidElement<any>(children) && (children.type === NumInput || (typeof children.type === 'string' && /^(input|select|textarea)$/.test(children.type))) ? children : null, alvo = campo ? campo.props.id || id : undefined;
  return (
    <div className={'field ' + (className || '')}>
      <label htmlFor={alvo}>{label}</label>
      {campo ? cloneElement(campo, { id: alvo }) : children}
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

// número com vírgula decimal (pt-BR) sem brigar com o teclado do celular
export function NumInput({ value, onChange, suffix, prefix, step, placeholder, id, decimals = 2, autoFocus }: {
  value: number | undefined | null; onChange: (v: number | undefined) => void; suffix?: string; prefix?: string; step?: number; placeholder?: string; id?: string; decimals?: number; autoFocus?: boolean;
}) {
  const fmt = (v: number | undefined | null) => (v == null || !Number.isFinite(v) ? '' : String(Math.round(v * 10 ** decimals) / 10 ** decimals).replace('.', ','));
  const [txt, setTxt] = useState(fmt(value));
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setTxt(fmt(value)); }, [value]);
  return (
    <div className="input-wrap">
      {prefix && <span style={{ position: 'absolute', left: 14, color: 'var(--muted)', fontWeight: 700, fontSize: '.9rem' }}>{prefix}</span>}
      <input
        id={id} className="input num" inputMode="decimal" placeholder={placeholder} autoFocus={autoFocus}
        style={prefix ? { paddingLeft: 44 } : undefined}
        value={txt}
        onFocus={() => { focused.current = true; }}
        onBlur={() => { focused.current = false; setTxt(fmt(value)); }}
        onChange={e => {
          const t = e.target.value.replace(/[^\d,.-]/g, '');
          setTxt(t);
          const n = parseFloat(t.replace(/\./g, '').replace(',', '.'));
          onChange(t.trim() === '' ? undefined : Number.isFinite(n) ? n : undefined);
        }}
      />
      {suffix && <span className="suffix">{suffix}</span>}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <label className="switch" aria-label={label}>
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span />
    </label>
  );
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="tablist">
      {options.map(([v, l]) => (
        <button key={v} role="tab" aria-selected={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>
      ))}
    </div>
  );
}

export function Bar({ pct, tone }: { pct: number; tone?: 'purple' | 'warn' | 'bad' }) {
  return <div className={'bar ' + (tone || '')}><i style={{ width: `${Math.max(0, Math.min(100, pct * 100))}%` }} /></div>;
}

export function Ring({ pct, label, color = 'var(--lime-600)', size = 84 }: { pct: number; label?: string; color?: string; size?: number }) {
  const r = (size - 12) / 2, c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, pct));
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--brand-50)" strokeWidth="10" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - p)} style={{ transition: 'stroke-dashoffset .7s' }} />
      </svg>
      <b>{label ?? Math.round(p * 100) + '%'}</b>
    </div>
  );
}

export function Empty({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <img src={mascot()} alt="" />
      <div className="col" style={{ gap: 8 }}>
        <div><h3>{title}</h3><p className="muted small">{text}</p></div>
        {action}
      </div>
    </div>
  );
}

export function Toasts() {
  const list = useToasts();
  return (
    <div className="toasts" aria-live="polite">
      {list.map(t => (
        <div key={t.id} className={'toast ' + (t.tone === 'err' ? 'err' : '')}>
          <Icon name={t.tone === 'err' ? 'alert' : t.tone === 'info' ? 'info' : 'checkCircle'} size={18} />
          <span>{t.text}</span>
          {t.action && <button onClick={t.action.run}>{t.action.label}</button>}
        </div>
      ))}
    </div>
  );
}

export function avatarFor(name?: string) {
  const n = (name || getSession()?.name || '').toLowerCase();
  const custom = photoFor(n);
  if (custom) return custom;
  if (n.startsWith('bea')) return '/media/avatar-beatriz.webp';
  if (n.startsWith('b')) return '/media/avatar-barbara.webp';
  return mascot();
}

export function Confirm({ open, title, text, ok = 'Confirmar', danger, onOk, onClose }: { open: boolean; title: string; text: string; ok?: string; danger?: boolean; onOk: () => void; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <p className="muted" style={{ marginBottom: 18 }}>{text}</p>
      <div className="row">
        <button className="btn line grow" onClick={onClose}>Cancelar</button>
        <button className={'btn grow ' + (danger ? 'danger' : 'purple')} onClick={() => { onOk(); onClose(); }}>{ok}</button>
      </div>
    </Sheet>
  );
}

export function MiniBars({ data }: { data: { label: string; v: number; hi?: boolean; title?: string }[] }) {
  const max = Math.max(1, ...data.map(d => d.v));
  return (
    <div className="bars" role="img" aria-label="Gráfico de barras">
      {data.map((d, i) => (
        <div key={i} className={'b ' + (d.hi ? 'today' : '')} title={d.title}>
          <i style={{ height: `${(d.v / max) * 100}%` }} />
          <span>{d.label}</span>
        </div>
      ))}
    </div>
  );
}

// comprime foto para JPEG pequeno (provas e etiquetas)
export async function compressImage(file: Blob, maxSide = 1280, quality = 0.72): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise<Blob>(ok => c.toBlob(b => ok(b!), 'image/jpeg', quality));
  } finally { URL.revokeObjectURL(url); }
}
