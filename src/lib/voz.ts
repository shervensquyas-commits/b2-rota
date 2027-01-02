// A voz do B2-Bot: falas curtas já gravadas com voz natural. Sem gravação fica só o texto; nunca a voz robótica do celular.
import { FALAS_NAV, type FalaNav } from './vozRota';
export type Fala = 'entregue' | 'amanha' | 'devolver' | 'dica' | 'avisar' | 'ordem' | 'abrir' | 'feito' | 'feito2' | 'repete' | 'qual' | 'proxima' | 'numeros' | 'cancela';
export interface Voz { id: string; nome: string; v: string }
const FALAS: Fala[] = ['entregue', 'amanha', 'devolver', 'dica', 'avisar', 'ordem', 'abrir', 'feito', 'feito2', 'repete', 'qual', 'proxima', 'numeros', 'cancela'];
const K = 'b2-voz-bot', KL = 'b2-voz-lista', MUDO = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
const le = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, guarda = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* */ } };
let lista: Voz[] = [], a: HTMLAudioElement | null = null, de = ''; try { lista = JSON.parse(le(KL) || '[]'); } catch { /* */ }
const sons = new Map<Fala, string>();
export const vozes = () => lista;
/** Voz em uso, ou null quando está desligada ou ainda não há gravações. */
export const vozAtual = () => le(K) === '0' ? null : lista.find(x => x.id === le(K)) || lista[0] || null;
export const escolheVoz = (id: string | null) => { guarda(K, id || '0'); cala(); };
let vez = 0;
export const cala = () => { vez++; if (a) { a.onended = null; a.pause(); } };
/** Toca as gravações em seguida, como uma frase só. A nova cala a anterior. */
function toca(urls: string[]) {
  cala(); const n = vez, vai = (i: number) => { if (n !== vez || !urls[i]) return; try { a ||= new Audio(); a.onended = () => vai(i + 1); a.src = urls[i]; void a.play()?.catch(() => {}); } catch { /* o texto está na tela */ } }; vai(0);
}
/** O iPhone só deixa tocar depois de um toque: aproveita o toque no microfone. */
export function acorda() { cala(); try { a ||= new Audio(); a.src = MUDO; void a.play()?.catch(() => {}); } catch { /* */ } }
/** Traz as falas antes de precisar delas. */
export async function prepara(): Promise<void> {
  try { const r = await fetch('/media/voz/lista.json', { cache: 'no-cache' }); if (r.ok) { lista = await r.json(); guarda(KL, JSON.stringify(lista)); } } catch { /* sem internet: usa a lista guardada */ }
  const v = vozAtual(); if (!v || de === v.id + v.v) return; de = v.id + v.v; sons.forEach(u => URL.revokeObjectURL(u)); sons.clear();
  await Promise.all(FALAS.map(async f => { try { const r = await fetch(`/media/voz/${v.id}/${f}.mp3?v=${v.v}`); if (r.ok && de === v.id + v.v) sons.set(f, URL.createObjectURL(await r.blob())); } catch { de = ''; } }));
}
export function diz(f: Fala) { const u = vozAtual() && sons.get(f); if (u) toca([u]); }

/** Resposta de uma pergunta frequente. Devolve false quando ela não tem gravação. */
export async function falaFaq(id: string): Promise<boolean> {
  if (!vozAtual()) return false; const n = ++pedidoFaq;
  try { const r = await fetch(`/media/voz/faq/${id}.mp3?v=f1`); if (!r.ok || !/audio/.test(r.headers.get('content-type') || '')) return false; const b = await r.blob(); if (n === pedidoFaq) { if (ultima) URL.revokeObjectURL(ultima); toca([ultima = URL.createObjectURL(b)]); } return true; } catch { return false; }
}
let pedidoFaq = 0, ultima = '';
export const calaFaq = () => { pedidoFaq++; cala(); };

// Navegação: manobras gravadas, guardadas no celular para funcionarem sem internet.
const KN = 'b2-voz-rota', VN = 'n1', nav = new Map<FalaNav, string>(); let pedindo: Promise<unknown> | null = null;
export const vozRota = () => le(KN) !== '0';
export const ligaVozRota = (on: boolean) => { guarda(KN, on ? '1' : '0'); if (!on) cala(); };
export const preparaRota = () => pedindo ||= Promise.all(FALAS_NAV.filter(f => !nav.has(f)).map(async f => { try { const r = await fetch(`/media/voz/nav/${f}.mp3?v=${VN}`); if (r.ok) nav.set(f, URL.createObjectURL(await r.blob())); } catch { /* tenta na próxima */ } })).finally(() => { pedindo = null; });
/** Faltou uma gravação da frase: cala. Meia instrução confunde mais do que ajuda. Com o ajudante aberto também, para não falar por cima dela. */
export function guia(l: FalaNav[]) { if (!l.length || !vozRota() || document.querySelector('.ajd')) return; const u = l.map(f => nav.get(f)); if (u.every(Boolean)) toca(u as string[]); }
