import { payFor, period, unitsOf, type Ctx } from './calc';
import { today } from './format';
export type GarageVehicle = 'car' | 'van' | 'moto';
export const GARAGE_VEHICLES: Record<GarageVehicle,string> = { car:'Carro compacto', van:'Van de entrega', moto:'Moto de entrega' };
/** Apenas a representação visual. Não muda cadastro, checklist, rota ou tarifa. */
export function garageVehicle(v: Ctx['vehicle']): GarageVehicle {
  const name = (v?.model || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  if (/\b(moto|motocicleta|scooter|biz|pop|cg|titan|factor|fazer|pcx|nmax|neo|bros|xtz)\b/.test(name)) return 'moto';
  if (v?.body === 'furgao' || /\b(furgao|van|fiorino|ducato|sprinter|master|transit|kangoo|partner|berlingo)\b/.test(name)) return 'van';
  return 'car';
}
const percent = (n: number,d: number): number | null => Number.isFinite(n) && Number.isFinite(d) && d > 0 ? Math.max(0,Math.round(n/d*100)) : null;
export function garageMetrics(data: Ctx, date = today()) {
  const rows = data.deliveries.filter(d=>d.date===date);
  const p = period(date,date,data);
  const all = unitsOf(rows), delivered=p.delivered, failed=p.failed, pending=p.pending;
  const expected=rows.filter(d=>d.status!=='falhou').reduce((n,d)=>n+payFor(d,data),0);
  const deliveryGoal=data.settings.goals?.delDay || 0, profitGoal=data.settings.goals?.profitDay || 0;
  return { all, delivered, failed, pending, processed:delivered+failed, deliveredPercent:percent(delivered,all), processedPercent:percent(delivered+failed,all), expected, revenue:p.revenue, profit:p.profit, kmReal:p.kmReal, deliveryGoal, profitGoal, deliveryGoalPercent:percent(delivered,deliveryGoal), profitGoalPercent:percent(p.profit,profitGoal) };
}
