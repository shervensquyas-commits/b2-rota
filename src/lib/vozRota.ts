// Que gravações juntar para cada aviso do caminho. Regras puras. O nome da rua fica na tela: gravado não dá para ter todos.
export type FalaNav = 'd100' | 'd150' | 'd200' | 'depois' | 'esq' | 'dir' | 'retorno' | 'frente' | 'fimEsq' | 'fimDir' | 'rotSai' | 'entra' | 'rot1' | 'rot2' | 'rot3' | 'rot4' | 'siga' | 'outro' | 'chegou' | 'regiao' | 'salva' | 'abastecer' | 'comer' | 'parada';
export const FALAS_NAV: FalaNav[] = ['d100', 'd150', 'd200', 'depois', 'esq', 'dir', 'retorno', 'frente', 'fimEsq', 'fimDir', 'rotSai', 'entra', 'rot1', 'rot2', 'rot3', 'rot4', 'siga', 'outro', 'chegou', 'regiao', 'salva', 'abastecer', 'comer', 'parada'];
interface Manobra { type: string; modifier: string; exit?: number }
/** A gravação da manobra, ou null quando não há o que dizer (melhor calar do que dizer errado). */
export function manobra(s?: Manobra): FalaNav | null {
  if (!s) return null; const m = s.modifier, lado = /left/.test(m) ? 'E' : /right/.test(m) ? 'D' : '';
  if (s.type === 'depart' || s.type === 'arrive') return null;
  if (s.type === 'roundabout' || s.type === 'rotary') return ({ 1: 'rot1', 2: 'rot2', 3: 'rot3', 4: 'rot4' } as Record<number, FalaNav>)[s.exit || 0] || null;
  if (s.type === 'exit roundabout' || s.type === 'exit rotary') return 'rotSai';
  if (s.type === 'new name' && (!m || m === 'straight')) return null; // a rua só mudou de nome
  if (m === 'uturn') return 'retorno';
  if (s.type === 'end of road' && lado) return lado === 'E' ? 'fimEsq' : 'fimDir';
  if (s.type === 'merge' && !lado) return 'entra';
  return lado === 'E' ? 'esq' : lado === 'D' ? 'dir' : m === 'straight' || !m ? 'frente' : null;
}
/** Distância redonda mais perto. Longe disso não fala distância nenhuma. */
export const distancia = (m: number): FalaNav | null => m >= 75 && m < 125 ? 'd100' : m >= 125 && m < 175 ? 'd150' : m >= 175 && m < 235 ? 'd200' : null;
/** "Daqui a duzentos metros, vire à direita." Sem distância redonda, espera o aviso de perto. */
export const aviso = (s: Manobra | undefined, metros?: number): FalaNav[] => { const v = manobra(s); if (!v) return []; if (metros == null) return [v]; const d = distancia(metros); return d ? [d, v] : []; };
