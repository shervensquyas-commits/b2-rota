// Regras puras do modo leve: decide pelo que o celular mostrou, não pelo modelo.
export interface Amostra { fps: number; preso: number } // preso: parte do tempo (0 a 1) com a tela parada mais de 100 ms
export const ruim = (a: Amostra) => a.fps < 20 || a.preso > .35;
/** Três medidas ruins nas últimas quatro. Um engasgo solto (abrir o mapa, sincronizar) não conta. */
export const pesado = (l: Amostra[]) => l.slice(-4).filter(ruim).length >= 3;
/** Pouca memória ou poucos núcleos. Só no Android: o iPhone não informa a memória e mostra menos núcleos do que tem. */
export const fraco = (mem?: number, cores?: number) => mem != null && (mem <= 2 || (cores != null && cores <= 4));
export function mede(quadros: number[]): Amostra {
  const tot = quadros.reduce((s, x) => s + x, 0); if (!tot) return { fps: 60, preso: 0 };
  return { fps: quadros.length * 1000 / tot, preso: quadros.reduce((s, x) => s + (x > 100 ? x : 0), 0) / tot };
}
