import { Suspense, type ComponentProps } from 'react';
import { lazyRetry } from '../lib/lazy';
import type { MapView as Real } from './MapaReal';
export type { Pin, CarPos, Info3D } from './MapaReal';

// O mapa é a peça mais pesada do app: vem à parte, para o Início abrir sem esperar por ele.
const carrega = () => import('./MapaReal');
const Mapa = lazyRetry<ComponentProps<typeof Real>>(() => carrega().then(m => ({ default: m.MapView })));
/** Já com o app aberto, deixa o mapa pronto para o primeiro toque em Rotas. */
export const adiantaMapa = () => { void carrega().catch(() => {}); };

export function MapView(p: ComponentProps<typeof Real>) {
  return <Suspense fallback={<div className={'map ' + (p.className || '')} aria-busy="true">{p.children}</div>}><Mapa {...p} /></Suspense>;
}
