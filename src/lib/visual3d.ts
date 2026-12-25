// Visual 3D (em teste): fica ligado só no aparelho de quem ligou em Perfil → Visual 3D.
import { useSyncExternalStore } from 'react';
const K = 'b2-visual3d', subs = new Set<() => void>();
const ler = () => { try { return localStorage.getItem(K) === '1'; } catch { return false; } };
let ligado = ler(), gl: boolean | null = null;
export function temWebGL() { if (gl == null) { try { const c = document.createElement('canvas'), x = c.getContext('webgl2'); gl = !!x; x?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { gl = false; } } return gl; }
export const calmo = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const visual3d = () => ligado && temWebGL();
export function setVisual3d(on: boolean) { ligado = on; try { if (on) localStorage.setItem(K, '1'); else localStorage.removeItem(K); } catch { /* */ } subs.forEach(f => f()); }
export const useVisual3d = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, visual3d, () => false);
/** Se o 3D falhar neste aparelho, volta ao mapa normal nesta sessão (não mexe na escolha guardada). */
export function falhou3d(e: unknown) { console.warn('3D', e); gl = false; subs.forEach(f => f()); }
