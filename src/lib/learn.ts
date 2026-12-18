// Aprendizagem da rota: compara o que o app previu com o que aconteceu de verdade.
// Cada entrega otimizada guarda a previsão (legMin = minutos de carro desde a parada
// anterior). Quando ela marca "Entregue", a hora real (doneAt) mostra quanto demorou.
// Daqui saem dois números que afinam as próximas rotas:
//   - tempo na porta (estacionar, achar a casa, entregar)
//   - fator de trânsito (quanto o carro real demora face ao mapa)
import type { Delivery, Settings } from './db';

export interface RouteModel {
  stopMin: number;       // minutos por entrega na porta
  driveFactor: number;   // 1 = igual ao mapa; 1,3 = 30% mais lento
  samples: number;
  learned: boolean;
}

const median = (a: number[]) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const t = (iso?: string) => (iso ? new Date(iso).getTime() : NaN);

interface Sample { gap: number; leg: number; door?: number; drive?: number }

/** Pares de entregas seguidas (mesmo dia, mesma pessoa) com previsão e hora real. */
function samples(deliveries: Delivery[], since?: string): Sample[] {
  const groups = new Map<string, Delivery[]>();
  for (const d of deliveries) {
    if (d.status !== 'entregue' || !d.doneAt || d.legMin == null) continue;
    if (since && d.doneAt < since) continue;
    const k = d.date + '|' + (d.doneBy || '');
    (groups.get(k) || groups.set(k, []).get(k)!).push(d);
  }
  const out: Sample[] = [];
  for (const list of groups.values()) {
    list.sort((a, b) => t(a.doneAt) - t(b.doneAt));
    for (let i = 1; i < list.length; i++) {
      const gap = (t(list[i].doneAt) - t(list[i - 1].doneAt)) / 60000;
      if (gap < 0.3 || gap > 30 || list[i].legMin === 0) continue; // >30 min entre duas: pausa ou ponto errado, não ensina nada // pausa, almoço ou marcação em lote: não serve para aprender
      // só quando seguiu a ordem prevista (a previsão do trajeto é da parada anterior da rota)
      if (list[i].seq != null && list[i - 1].seq != null && list[i].seq !== list[i - 1].seq! + 1) continue;
      const cur = list[i];
      // com a hora de chegada (GPS) separamos o carro do tempo na porta
      const arr = t(cur.arrivedAt);
      const door = Number.isFinite(arr) ? (t(cur.doneAt) - arr) / 60000 : undefined;
      const drive = Number.isFinite(arr) ? (arr - t(list[i - 1].doneAt)) / 60000 : undefined;
      out.push({ gap, leg: cur.legMin!, door: door != null && door >= 0 && door < 40 ? door : undefined, drive: drive != null && drive >= 0 && drive < 60 ? drive : undefined });
    }
  }
  return out.slice(-400);
}

export function routeModel(deliveries: Delivery[], s: Pick<Settings, 'stopMin'> & { learnSince?: string }): RouteModel {
  const sm = samples(deliveries, s.learnSince);
  const base = { stopMin: s.stopMin || 4, driveFactor: 1, samples: sm.length, learned: false };
  if (sm.length < 8) return base;
  // tempo na porta: o que sobra depois do carro, nas paradas curtas (o carro pesa pouco)
  const doors = sm.filter(x => x.door != null).map(x => x.door!);
  const shortLegs = sm.filter(x => x.leg <= 2);
  const stopRaw = doors.length >= 5 ? median(doors) : median((shortLegs.length >= 5 ? shortLegs : sm).map(x => x.gap - x.leg));
  const stopMin = clamp(stopRaw, 0.5, 8); // na porta raramente passa de 8 min; mais do que isso é erro de ponto ou pausa
  const drives = sm.filter(x => x.drive != null && x.leg >= 1);
  const longLegs = sm.filter(x => x.leg >= 2);
  const fRaw = drives.length >= 5 ? median(drives.map(x => x.drive! / x.leg)) : longLegs.length >= 5 ? median(longLegs.map(x => (x.gap - stopMin) / x.leg)) : 1;
  const driveFactor = clamp(fRaw, 0.7, 1.8);
  // mistura com o valor de partida enquanto há poucos dados
  const w = sm.length / (sm.length + 15);
  return {
    stopMin: +(base.stopMin * (1 - w) + stopMin * w).toFixed(2),
    driveFactor: +(1 * (1 - w) + driveFactor * w).toFixed(3),
    samples: sm.length,
    learned: true,
  };
}

export interface DayRun {
  date: string; who: string; n: number;
  predictedMin: number; actualMin: number; errPct: number;
  perDelivery: number; // minutos reais por entrega
}

/** Dias com rota otimizada e concluída: previsto vs real. */
export function routeRuns(deliveries: Delivery[], days = 14): DayRun[] {
  const groups = new Map<string, Delivery[]>();
  for (const d of deliveries) {
    if (d.status !== 'entregue' || !d.doneAt || d.etaMin == null) continue;
    const k = d.date + '|' + (d.doneBy || '');
    (groups.get(k) || groups.set(k, []).get(k)!).push(d);
  }
  const out: DayRun[] = [];
  for (const [k, list] of groups) {
    if (list.length < 3) continue;
    list.sort((a, b) => t(a.doneAt) - t(b.doneAt));
    const first = list[0], last = list[list.length - 1];
    // real: da primeira à última entrega, mais o caminho até à primeira (previsto)
    const actual = (t(last.doneAt) - t(first.doneAt)) / 60000 + (first.legMin || 0) + (first.planStopMin || 0);
    const predicted = Math.max(...list.map(d => d.etaMin!)) - Math.min(...list.map(d => d.etaMin!)) + (first.legMin || 0) + (first.planStopMin || 0);
    if (!(predicted > 0) || !(actual > 0)) continue;
    const [date, who] = k.split('|');
    out.push({ date, who, n: list.length, predictedMin: predicted, actualMin: actual, errPct: (actual - predicted) / predicted, perDelivery: actual / list.length });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date)).slice(0, days);
}

/** Minutos até cada entrega pendente, a partir de agora, pela ordem da rota. */
export function liveEtas(ordered: Delivery[], m: RouteModel): Map<string, number> {
  const out = new Map<string, number>();
  let acc = 0;
  for (const d of ordered) {
    acc += (d.legMin ?? 5) * m.driveFactor;
    out.set(d.id, acc);
    acc += d.legMin === 0 ? Math.min(m.stopMin, 1.5) : m.stopMin; // 2º pacote na mesma porta é rápido
  }
  return out;
}

export function clock(minFromNow: number, from = Date.now()) {
  const d = new Date(from + minFromNow * 60000);
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}
