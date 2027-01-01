import { getSession, type Delivery } from './db';
export type Aviso = 'caminho' | 'cheguei' | 'ausente' | 'atraso';
const hora = (d: Date) => `${d.getHours()}h${String(d.getMinutes()).padStart(2, '0')}`;
/** "entre 14h10 e 14h40": janela honesta em volta da previsão, em múltiplos de 5 minutos. */
export function janela(min: number, agora = Date.now()) {
  const p5 = (t: number) => new Date(Math.round(t / 3e5) * 3e5), folga = Math.max(10, min * .2), a = p5(agora + Math.max(0, min - folga / 2) * 6e4), b = p5(agora + (min + folga + 5) * 6e4);
  return min <= 8 ? 'em alguns minutos' : `entre ${hora(a)} e ${hora(b)}`;
}
/** Mensagem pronta para o cliente. Quem envia é sempre a pessoa, no WhatsApp dela. */
export function textoAviso(d: Delivery, tipo: Aviso, min?: number | null, agora?: number) {
  const eu = (getSession()?.name || '').split(' ')[0], cli = (d.customer || '').trim().split(' ')[0], nome = cli.length > 1 ? cli[0].toUpperCase() + cli.slice(1).toLowerCase() : '';
  const oi = `Oi${nome ? `, ${nome}` : ''}! Aqui é ${eu ? `${eu}, ` : ''}da sua entrega${(d.packages || 1) > 1 ? ` (${d.packages} pacotes)` : ''}.`;
  if (tipo === 'cheguei') return `${oi} Já estou aqui na frente. Pode vir receber? 😊`;
  if (tipo === 'ausente') return `${oi} Passei aí agora e não encontrei ninguém. Tem algum vizinho que possa receber, ou prefere que eu tente em outro horário?`;
  if (tipo === 'atraso') return `${oi} Vou atrasar um pouquinho${min ? `, uns ${min} minutos` : ''}. Já já estou aí, tudo bem? 😊`;
  return `${oi} Estou a caminho e devo chegar ${min == null ? 'ainda hoje' : janela(min, agora)}. Tem alguém aí para receber? Se não, me diz com quem posso deixar. 😊`;
}
/** Telefone que o WhatsApp aceita: com DDD, ou 8 e 9 dígitos daqui (67). */
export const temZap = (d: Pick<Delivery, 'phone'>) => { const n = (d.phone || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, ''); return n.length >= 8 && n.length <= 11; };
