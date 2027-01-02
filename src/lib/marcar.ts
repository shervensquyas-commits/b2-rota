// Marcar entregue ou não entregue. Um lugar só, para o botão e para o ajudante fazerem exatamente o mesmo.
import { getSession, patch, sessionRev, type Delivery } from './db';
import { addDays, today } from './format';
import { scheduleSync } from './sync';

/** Onde está o celular agora (até 3 s). Serve para aprender a porta. */
export const ondeEstou = () => new Promise<{ lat: number; lng: number; acc: number } | null>(r => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => r({ lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy) }), () => r(null), { enableHighAccuracy: true, timeout: 3000, maximumAge: 15000 }) : r(null));
const volta = (x: Delivery): Partial<Delivery> => ({ status: x.status, date: x.date, doneAt: x.doneAt, doneBy: x.doneBy, failReason: x.failReason, rescheduledFrom: x.rescheduledFrom, returnState: x.returnState, receiver: x.receiver, seq: x.seq, trip: x.trip, proofLat: x.proofLat, proofLng: x.proofLng, proofAcc: x.proofAcc });
const avisa = (d: Delivery, pos: unknown) => window.dispatchEvent(new CustomEvent('b2-done', { detail: { id: d.id, date: d.date, pos } }));
/** Devolve a função que desfaz, ou null se a conta mudou a meio. */
export async function marcaEntregue(l: Delivery[], recebeu?: string, semLugar = false) {
  const rev = sessionRev(), pos = semLugar ? null : await ondeEstou(); if (rev !== sessionRev()) return null;
  const at = new Date().toISOString(), eu = getSession()?.name;
  for (const d of l) { await patch<Delivery>(d.id, { status: 'entregue', doneAt: at, doneBy: eu, receiver: recebeu || d.receiver, ...(pos ? { proofLat: pos.lat, proofLng: pos.lng, proofAcc: pos.acc } : {}) }); avisa(d, pos); }
  scheduleSync(300); return async () => { for (const d of l) await patch<Delivery>(d.id, volta(d)); scheduleSync(300); };
}
export async function marcaNaoDeu(l: Delivery[], motivo: string, depois: 'amanha' | 'devolver' | 'so') {
  const at = new Date().toISOString(), eu = getSession()?.name;
  for (const d of l) { await patch<Delivery>(d.id, depois === 'amanha' ? { status: 'pendente', rescheduledFrom: d.date, date: addDays(d.date > today() ? d.date : today(), 1), failReason: motivo, seq: undefined, trip: undefined } : { status: 'falhou', failReason: motivo, doneAt: at, doneBy: eu, returnState: depois === 'devolver' ? 'devolver' : undefined }); avisa(d, null); }
  scheduleSync(300); return async () => { for (const d of l) await patch<Delivery>(d.id, volta(d)); scheduleSync(300); };
}
