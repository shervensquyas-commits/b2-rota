// Telas novas (em teste): ligadas só no aparelho de quem ligou em Perfil → Visual novo.
import { useSyncExternalStore } from 'react';
const K = 'b2-novo', subs = new Set<() => void>();
const ler = () => { try { const v = localStorage.getItem(K); return v != null ? v === '1' : localStorage.getItem('b2-visual3d') === '1'; } catch { return false; } };
let on = ler();
const pinta = () => { try { if (on) document.documentElement.dataset.novo = ''; else delete document.documentElement.dataset.novo; } catch { /* */ } }; pinta();
export const novo = () => on;
export function setNovo(v: boolean) { on = v; try { localStorage.setItem(K, v ? '1' : '0'); } catch { /* */ } pinta(); subs.forEach(f => f()); }
export const useNovo = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, novo, () => false);
/** Toque leve ao confirmar um gesto (só onde o aparelho deixa). */
export const vibra = (ms: number | number[] = 8) => { try { navigator.vibrate?.(ms); } catch { /* */ } };
export const calma = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
