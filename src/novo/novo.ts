// Telas novas: ligadas de fábrica. Quem preferir o jeito antigo desliga em Perfil → Visual do app.
import { useSyncExternalStore } from 'react';
import { leve } from '../lib/leve';
const K = 'b2-novo', subs = new Set<() => void>();
const ler = () => { try { const v = localStorage.getItem(K); return v !== '0'; } catch { return true; } };
let on = ler();
const pinta = () => { try { if (on) document.documentElement.dataset.novo = ''; else delete document.documentElement.dataset.novo; } catch { /* */ } }; pinta();
export const novo = () => on;
export function setNovo(v: boolean) { on = v; try { localStorage.setItem(K, v ? '1' : '0'); } catch { /* */ } pinta(); subs.forEach(f => f()); }
export const useNovo = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, novo, () => true);
/** Toque leve ao confirmar um gesto (só onde o aparelho deixa). */
export const vibra = (ms: number | number[] = 8) => { try { navigator.vibrate?.(ms); } catch { /* */ } };
/** Quem abre sempre o Waze passa a ter o Waze no botão grande. */
const KW = 'b2-usa-waze';
export const usaWaze = () => { try { return Number(localStorage.getItem(KW)) >= 3; } catch { return false; } };
export const contaIda = (waze: boolean) => { try { localStorage.setItem(KW, String(Math.max(0, Math.min(6, Number(localStorage.getItem(KW) || 0) + (waze ? 1 : -2))))); } catch { /* */ } };
export const calma = () => leve() || matchMedia('(prefers-reduced-motion: reduce)').matches;
