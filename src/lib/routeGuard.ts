// Regras puras da ordem da rota (sem imports, testáveis à parte): a ordem só muda sozinha antes de a rota começar.
export interface OrderRow { id: string; seq?: number; status?: string; arrivedAt?: string }

export const hasOrder = (rows: OrderRow[]) => rows.some(d => d.seq != null);

/** Rota em curso: já se abriu a navegação deste dia, ou há ordem e já se chegou a (ou tratou) alguma entrega. */
export const routeActive = (started: boolean, day: OrderRow[]) =>
  started || (hasOrder(day) && day.some(d => d.status !== 'pendente' || !!d.arrivedAt));

/** O app pode recalcular a ordem sem a pessoa pedir? */
export const mayAutoOptimize = (x: { nav: boolean; manual: boolean; active: boolean }) => !x.nav && !x.manual && !x.active;

/** “Iniciar rota”: nunca recalcula por cima de uma ordem que já existe sem perguntar. */
export function startAction(x: { cached: boolean; stale: boolean; ordered: boolean }): 'continuar' | 'calcular' | 'perguntar' {
  if (x.cached && !x.stale) return 'continuar';
  return x.ordered ? 'perguntar' : 'calcular';
}

/** Depois de uma entrega: só lembra que dá para refazer. Não calcula, não lê GPS e não grava. */
export const maySuggestRedo = (x: { nav: boolean; sameSession: boolean; enabled: boolean; manual: boolean; cached: boolean; pending: number }) =>
  !x.nav && x.sameSession && x.enabled && !x.manual && x.cached && x.pending >= 2;

/** A ordem mostrada ainda é a do traçado guardado? (entregas já tratadas não contam) */
export function sameRouteOrder(trips: { ids: string[] }[] | undefined, ids: string[]): boolean {
  const left = new Set(ids), saved = (trips || []).flatMap(t => t.ids).filter(id => left.has(id));
  return saved.length === ids.length && saved.every((id, i) => id === ids[i]);
}

/** Troca duas paradas de lugar. Se alguma entrega ainda não tem ordem, fixa a lista toda como está na tela. */
export function swapPatches<T extends { id: string; seq?: number; trip?: number }>(list: T[], a: number, b: number): { id: string; seq: number; trip?: number }[] {
  const A = list[a], B = list[b]; if (!A || !B || a === b) return [];
  if (list.every(d => d.seq != null)) return [{ id: A.id, seq: B.seq!, trip: B.trip }, { id: B.id, seq: A.seq!, trip: A.trip }];
  const next = [...list]; next[a] = B; next[b] = A; let trip = 1;
  return next.map((d, i) => { trip = Math.max(trip, list[i].trip ?? trip); return { id: d.id, seq: i, trip }; });
}
