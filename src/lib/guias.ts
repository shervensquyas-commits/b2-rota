import dados from './guias.json';
// Passo a passo com as telas de verdade. As imagens e os pontos de toque saem de scripts/guias.py, com dados inventados.
export interface Passo { img: string; t: string; x?: number; y?: number }
export interface Guia { id: string; t: string; d: string; passos: Passo[] }
export const GUIAS = dados.guias as Guia[];
export const VG = dados.v as string;
