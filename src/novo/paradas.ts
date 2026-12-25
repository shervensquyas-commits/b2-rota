import { addrKey } from '../lib/geo';
import { groupStops } from '../lib/geoSafety';
import type { Delivery } from '../lib/db';

/** Nº de cada parada na ordem da rota. O mesmo número do pino no mapa: pacotes do mesmo endereço dividem o número. */
export function numeros(pendentes: Delivery[]) {
  const o = [...pendentes].sort((a, b) => (a.trip ?? 99) - (b.trip ?? 99) || (a.seq ?? 999) - (b.seq ?? 999)), m = new Map<string, number>();
  const g = new Map(groupStops(o, addrKey, 0).flatMap(x => x.map(d => [d.id, x[0].id] as const)));
  let k = 0, ant = '';
  for (const d of o) { const q = g.get(d.id)!; if (q !== ant) k++; ant = q; m.set(d.id, k); }
  return m;
}
