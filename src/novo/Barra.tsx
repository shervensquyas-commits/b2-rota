import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { go, type Data } from '../lib/store';
import { today, daysBetween } from '../lib/format';
import { useSeason } from '../lib/season';
import { calma, vibra } from './novo';

/** Barra de baixo: a pastilha corre até à aba tocada; também dá para arrastar o dedo por cima e largar na aba. */
export function Barra({ itens, ativo, data }: { itens: { k: string; l: string; i: string }[]; ativo: string; data: Data }) {
  const nav = useRef<HTMLElement>(null), pil = useRef<HTMLSpanElement>(null), festa = useSeason(), ant = useRef<number | null>(null);
  const [dedo, setDedo] = useState<number | null>(null), [baixa, setBaixa] = useState(false);
  const idx = itens.findIndex(n => n.k === ativo), alvo = dedo ?? idx;
  const t = today(), hoje = data.deliveries.filter(d => d.date === t), feitas = hoje.filter(d => d.status !== 'pendente').length, faltam = hoje.length - feitas;
  const atras = data.bills.some(b => !b.paidAt && daysBetween(t, b.due) < 0);
  const ini = useRef<{ x: number; id: number; mexeu: boolean } | null>(null), ultimo = useRef(-1);
  const poe = (i: number) => { const n = nav.current, p = pil.current, a = n?.querySelectorAll<HTMLElement>('a')[i]; if (!n || !p) return; if (!a) { p.style.opacity = '0'; return; } p.style.opacity = '1'; const x = a.offsetLeft + a.offsetWidth / 2; n.style.setProperty('--x', x + 'px'); const de = ant.current; ant.current = x; if (de != null && Math.abs(de - x) > 4 && !calma()) p.firstElementChild?.animate([{ transform: 'scale(1)' }, { transform: `scale(${1 + Math.min(.55, Math.abs(de - x) / 300)}, .72)`, offset: .4 }, { transform: 'scale(.9, 1.12)', offset: .75 }, { transform: 'scale(1)' }], { duration: 460, easing: 'ease-out' }); };
  useLayoutEffect(() => { poe(alvo); }, [alvo, baixa]);
  useEffect(() => { const r = new ResizeObserver(() => poe(alvo)); if (nav.current) r.observe(nav.current); return () => r.disconnect(); }, [alvo]);
  // a descer a página, encolhe para mostrar mais; a subir, volta
  useEffect(() => { let y0 = scrollY; const f = () => { const y = scrollY; if (Math.abs(y - y0) < 10) return; setBaixa(y > y0 && y > 80); y0 = y; }; addEventListener('scroll', f, { passive: true }); setBaixa(false); return () => removeEventListener('scroll', f); }, [ativo]);
  const em = (x: number) => { const as = [...nav.current!.querySelectorAll('a')]; let m = 0, d = 1e9; as.forEach((a, i) => { const b = a.getBoundingClientRect(), q = Math.abs(b.left + b.width / 2 - x); if (q < d) { d = q; m = i; } }); return m; };
  return (
    <nav ref={nav} className={'barra' + (baixa ? ' baixa' : '') + (dedo != null ? ' pega' : '')} aria-label="Menu principal"
      onPointerDown={e => { ini.current = { x: e.clientX, id: e.pointerId, mexeu: false }; }}
      onPointerMove={e => { const s = ini.current; if (!s || s.id !== e.pointerId) return; if (!s.mexeu && Math.abs(e.clientX - s.x) > 12) { s.mexeu = true; nav.current!.setPointerCapture(e.pointerId); } if (s.mexeu) { const i = em(e.clientX); if (i !== ultimo.current) { ultimo.current = i; vibra(5); setDedo(i); } } }}
      onPointerUp={() => { const s = ini.current; ini.current = null; ultimo.current = -1; if (s?.mexeu && dedo != null) { go(itens[dedo].k); setTimeout(() => setDedo(null), 60); } }}
      onPointerCancel={() => { ini.current = null; ultimo.current = -1; setDedo(null); }}>
      {festa && <span className="barra-fio" aria-hidden="true">{Array.from({ length: 13 }, (_, i) => <i key={i} style={{ background: festa.tint[i % festa.tint.length], animationDelay: `${(i % 4) * .35}s` }} />)}</span>}
      <span ref={pil} className="barra-pil" aria-hidden="true"><b /><span key={alvo} className="barra-fa">{Array.from({ length: 7 }, (_, i) => <i key={i} style={{ ['--a' as any]: `${-90 + (i - 3) * 27}deg`, background: festa ? festa.tint[i % festa.tint.length] : i % 2 ? 'var(--lime)' : '#b98aff' }} />)}</span></span>
      <span className="barra-fundo" aria-hidden="true" />
      {itens.map((n, i) => (
        <a key={n.k} href={'#' + n.k} draggable={false} className={(alvo === i ? 'on ' : '') + 'b-' + n.k} aria-current={idx === i ? 'page' : undefined}
          onClick={e => { vibra(); if (idx === i) { e.preventDefault(); go(n.k); scrollTo({ top: 0, behavior: 'smooth' }); } }}>
          <span className="barra-ic">
            {n.k === 'rotas' && hoje.length > 0 && <svg className="barra-anel" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="16" /><circle className="v" cx="18" cy="18" r="16" pathLength={100} strokeDasharray={`${feitas / hoje.length * 100} 100`} /></svg>}
            <Icon name={n.i} size={22} />
            {n.k === 'entregas' && faltam > 0 && <b className="barra-num">{faltam > 99 ? '99+' : faltam}</b>}
            {n.k === 'financeiro' && atras && <b className="barra-num ponto" />}
          </span>
          <span className="barra-l">{n.l}</span>
        </a>
      ))}
    </nav>
  );
}
