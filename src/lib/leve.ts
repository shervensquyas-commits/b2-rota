// Modo leve: sem 3D, sem enfeite em movimento e sem desfoque. Liga sozinho em celular fraco ou que está travando.
import { useSyncExternalStore } from 'react';
import { fraco, mede, pesado, type Amostra } from './leveCore';
export type Modo = 'auto' | 'leve' | 'completo';
const K = 'b2-modo', KA = 'b2-modo-travou', subs = new Set<() => void>();
const le = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, grava = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* */ } };
const n = navigator as Navigator & { deviceMemory?: number };
let modo: Modo = (['leve', 'completo'].includes(le(K) || '') ? le(K) : 'auto') as Modo;
let travou = le(KA) === '1' || fraco(n.deviceMemory, n.hardwareConcurrency);
const pinta = () => { const r = document.documentElement; if (leve()) r.dataset.leve = ''; else delete r.dataset.leve; };
export const leve = () => modo === 'leve' || (modo === 'auto' && travou);
export const modoLeve = () => modo;
pinta();
export function setModo(m: Modo) { modo = m; grava(K, m); if (m === 'auto') { travou = fraco(n.deviceMemory, n.hardwareConcurrency); grava(KA, '0'); } pinta(); subs.forEach(f => f()); }
export const aoMudar = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useModo = () => useSyncExternalStore(aoMudar, modoLeve, () => 'auto' as Modo);
export const useLeve = () => useSyncExternalStore(aoMudar, leve, () => false);

/** Mede 2 s a cada 12 s, só com o app na tela. Quando percebe que trava, troca e avisa uma vez. */
export function vigia(avisa: () => void) {
  let l: Amostra[] = [], desde = performance.now(), medindo = false;
  document.addEventListener('visibilitychange', () => { desde = performance.now(); });
  setInterval(() => {
    if (medindo || leve() || modo !== 'auto' || document.hidden || performance.now() - desde < 8000 || document.querySelector('.abertura')) return;
    medindo = true; const q: number[] = []; const i = performance.now(); let a = i, marca = desde;
    const f = (t: number) => {
      if (document.hidden || marca !== desde) { medindo = false; return; }
      if (t > a) q.push(t - a); a = t; if (t - i < 2000) { requestAnimationFrame(f); return; }
      medindo = false; l = [...l, mede(q)].slice(-4);
      if (pesado(l)) { l = []; travou = true; grava(KA, '1'); pinta(); subs.forEach(x => x()); avisa(); }
    };
    requestAnimationFrame(f);
  }, 12000);
}
