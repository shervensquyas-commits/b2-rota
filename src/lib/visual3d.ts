// Visual 3D: ligado de fábrica em celular que aguenta. Desliga em Perfil → Visual do app.
import { useSyncExternalStore } from 'react';
import { aoMudar, leve } from './leve';
const K = 'b2-visual3d', subs = new Set<() => void>();
/** Celular fraco (pouca memória ou processador) começa com o carrinho normal: na rua, bateria e fluidez valem mais. */
const aguenta = () => { const n = navigator as Navigator & { deviceMemory?: number }; return !(n.deviceMemory && n.deviceMemory < 4) && !(n.hardwareConcurrency && n.hardwareConcurrency < 6); };
const ler = () => { try { const v = localStorage.getItem(K); return v ? v === '1' : aguenta(); } catch { return false; } };
let ligado = ler(), gl: boolean | null = null;
export function temWebGL() { if (gl == null) { try { const c = document.createElement('canvas'), x = c.getContext('webgl2'); gl = !!x; x?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { gl = false; } } return gl; }
export const calmo = () => leve() || matchMedia('(prefers-reduced-motion: reduce)').matches;
aoMudar(() => subs.forEach(f => f()));
export const visual3d = () => ligado && !leve() && temWebGL();
export function setVisual3d(on: boolean) { ligado = on; try { localStorage.setItem(K, on ? '1' : '0'); } catch { /* */ } subs.forEach(f => f()); }
export const useVisual3d = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, visual3d, () => false);
/** Se o 3D falhar neste aparelho, volta ao mapa normal nesta sessão (não mexe na escolha guardada). */
export function falhou3d(e: unknown) { console.warn('3D', e); gl = false; subs.forEach(f => f()); }
