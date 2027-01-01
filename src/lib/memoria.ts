// Memória de endereço: o que as entregas passadas na mesma porta ensinam. Regras puras, sem banco nem tela.
import { canonicalNumber, matchingContext, sameNumber } from './geoSafety';
export interface MRow { id: string; date: string; status: string; street: string; number: string; complement?: string; district?: string; city?: string; cep?: string; geo?: string; lat?: number; lng?: number; doneAt?: string; failReason?: string; rescheduledFrom?: string; receiver?: string; notes?: string; dica?: string; proofLat?: number; proofLng?: number; proofAcc?: number; updated_at?: string; deleted?: boolean }
type Onde = Pick<MRow, 'street' | 'number' | 'complement' | 'district' | 'city' | 'cep'>;
const lim = (s?: string) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const dig = (s?: string) => { const c = (s || '').replace(/\D/g, ''); return c.length === 8 && c !== '79600000' ? c : ''; };
export type Rua = (s: string) => string; // nome da rua já normalizado
/** Mesma casa: rua e número iguais, sem bairro, cidade ou CEP que digam o contrário. */
export const mesmaCasa = (a: Onde, b: Onde, rua: Rua) => !!canonicalNumber(a.number) && !!lim(rua(a.street)) && lim(rua(a.street)) === lim(rua(b.street)) && sameNumber(a.number, b.number)
  && matchingContext(a.district, b.district) && matchingContext(a.city, b.city) && (!dig(a.cep) || !dig(b.cep) || dig(a.cep) === dig(b.cep));
const mesmaPorta = (a: Onde, b: Onde) => !lim(a.complement) || !lim(b.complement) || lim(a.complement) === lim(b.complement);
export const metros = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => Math.hypot((a.lat - b.lat) * 110540, (a.lng - b.lng) * 111320 * Math.cos(a.lat * Math.PI / 180));

export interface Memoria { vezes: number; ausente: number; falhas: string[]; ultima?: { date: string; hora?: number }; dica?: string; recebeu?: string }
const quando = (d: MRow) => d.doneAt || d.date;
/** O que mostrar antes de chegar. Vazio (null) se nunca se passou por ali. */
export function lembra(d: MRow, todas: MRow[], rua: Rua): Memoria | null {
  const l = todas.filter(x => !x.deleted && mesmaCasa(d, x, rua) && mesmaPorta(d, x)), outras = l.filter(x => x.id !== d.id), feitas = outras.filter(x => x.status === 'entregue').sort((a, b) => quando(b).localeCompare(quando(a)));
  // pacotes da mesma visita contam uma vez
  const dias = new Set(feitas.map(x => x.date)), falhas = l.filter(x => x.failReason && (x.id !== d.id || x.rescheduledFrom)), motivos = new Map<string, string>(); falhas.forEach(x => motivos.set((x.rescheduledFrom || x.date), x.failReason!.split(':')[0]));
  const comDica = l.filter(x => x.dica?.trim()).sort((a, b) => (b.updated_at || b.date).localeCompare(a.updated_at || a.date))[0], nota = outras.filter(x => (x.notes || '').trim().length > 5).sort((a, b) => b.date.localeCompare(a.date))[0];
  const u = feitas[0], hora = u?.doneAt ? new Date(u.doneAt).getHours() : undefined;
  const m: Memoria = { vezes: dias.size, ausente: [...motivos.values()].filter(x => /ausente/i.test(x)).length, falhas: [...motivos.values()], ultima: u && { date: u.date, hora }, dica: comDica?.dica?.trim() || nota?.notes?.trim(), recebeu: feitas.find(x => x.receiver?.trim())?.receiver?.trim() };
  return m.vezes || m.falhas.length || m.dica ? m : null;
}

export interface Porta { lat: number; lng: number; visitas: number }
/** Onde ficava o celular quando marcaram "Entregue" nesta casa. Duas visitas de acordo valem como certeza; uma só serve se não houver melhor. */
export function porta(d: Onde, todas: MRow[], rua: Rua): Porta | null {
  const prova = (x: MRow) => x.status === 'entregue' && !x.deleted && x.proofLat != null && x.proofLng != null && (x.proofAcc ?? 999) <= 30;
  const com = todas.filter(prova), P = (x: MRow) => ({ lat: x.proofLat!, lng: x.proofLng! });
  const boas = com.filter(x => mesmaCasa(d, x, rua)).filter(x => {
    if ((x.geo === 'num' || x.geo === 'manual') && x.lat != null && x.lng != null && metros(P(x), { lat: x.lat, lng: x.lng }) > 300) return false; // marcou longe da casa
    const t = +new Date(x.doneAt || 0), outras = com.filter(y => y.id !== x.id && !mesmaCasa(x, y, rua));
    if (outras.some(y => Math.abs(+new Date(y.doneAt || 0) - t) < 90e3)) return false; // marcou várias seguidas: não se sabe qual era a porta
    return new Set(outras.filter(y => metros(P(x), P(y)) < 30).map(y => lim(rua(y.street)) + '|' + canonicalNumber(y.number))).size < 3; // muitas casas no mesmo ponto: foi em casa ou na base
  });
  const dias = [...new Map(boas.map(x => [x.date, x])).values()]; if (!dias.length) return null;
  for (const a of dias) { const g = dias.filter(b => metros(P(a), P(b)) <= 40); if (g.length >= 2) return { lat: g.reduce((s, x) => s + x.proofLat!, 0) / g.length, lng: g.reduce((s, x) => s + x.proofLng!, 0) / g.length, visitas: g.length }; }
  return dias.length === 1 ? { ...P(dias[0]), visitas: 1 } : null; // visitas que não concordam não ensinam nada
}

/** Frase do bom-dia: o que as casas de hoje já ensinaram. */
export function memoriaDoDia(hoje: MRow[], todas: MRow[], rua: Rua): string {
  let sabe = 0, vazias = 0; const vistas: MRow[] = [], nums = new Set(hoje.map(d => canonicalNumber(d.number))), porNum = new Map<string, MRow[]>();
  for (const x of todas) { const k = canonicalNumber(x.number); if (k && nums.has(k)) porNum.set(k, [...(porNum.get(k) || []), x]); } // só compara com casas do mesmo número
  for (const d of hoje) { const k = canonicalNumber(d.number); if (!k || vistas.some(v => mesmaCasa(v, d, rua) && mesmaPorta(v, d))) continue; vistas.push(d); const m = lembra(d, porNum.get(k) || [], rua); if (m?.vezes || m?.dica) sabe++; if (m?.ausente) vazias++; }
  if (vazias) return vazias === 1 ? 'Uma casa de hoje já ficou sem ninguém. Vale avisar antes de ir.' : `${vazias} casas de hoje já ficaram sem ninguém. Vale avisar antes de ir.`;
  return sabe ? (sabe === 1 ? 'Você já conhece uma casa de hoje.' : `Você já conhece ${sabe} casas de hoje.`) : '';
}
