import { useEffect, useRef } from 'react';

export function SignaturePad({ onChange }: { onChange: (dataUrl: string | null) => void }) {
  const c = useRef<HTMLCanvasElement>(null);
  const drawn = useRef(false);
  useEffect(() => {
    const cv = c.current!;
    const r = cv.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = r.width * dpr; cv.height = r.height * dpr;
    const ctx = cv.getContext('2d')!;
    ctx.scale(dpr, dpr); ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = getComputedStyle(document.body).color;
    let last: { x: number; y: number } | null = null;
    const pos = (e: PointerEvent) => { const b = cv.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
    const down = (e: PointerEvent) => { cv.setPointerCapture(e.pointerId); last = pos(e); };
    const move = (e: PointerEvent) => {
      if (!last) return;
      const p = pos(e);
      ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke();
      last = p; drawn.current = true;
    };
    const up = () => {
      if (!last) return; last = null;
      if (drawn.current) {
        // exporta pequeno, em preto sobre transparente
        const out = document.createElement('canvas'); out.width = 480; out.height = Math.round(480 * cv.height / cv.width);
        const o = out.getContext('2d')!; o.drawImage(cv, 0, 0, out.width, out.height);
        onChange(out.toDataURL('image/png'));
      }
    };
    cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    return () => { cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up); };
  }, []);
  const clear = () => { const cv = c.current!; cv.getContext('2d')!.clearRect(0, 0, cv.width, cv.height); drawn.current = false; onChange(null); };
  return (
    <div className="col" style={{ gap: 6 }}>
      <canvas ref={c} className="sig" aria-label="Área de assinatura" />
      <div className="row between"><span className="hint">Assine com o dedo</span><button type="button" className="btn ghost sm" onClick={clear}>Limpar</button></div>
    </div>
  );
}
