// A voz do B2-Bot: falas curtas já gravadas com voz natural. Sem gravação fica só o texto; nunca a voz robótica do celular.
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
export const cala = () => { a?.pause(); };
/** O iPhone só deixa tocar depois de um toque: aproveita o toque no microfone. */
export function acorda() { if (!vozAtual()) return; try { a ||= new Audio(); a.src = MUDO; void a.play()?.catch(() => {}); } catch { /* */ } }
/** Traz as falas antes de precisar delas. */
export async function prepara(): Promise<void> {
  try { const r = await fetch('/media/voz/lista.json', { cache: 'no-cache' }); if (r.ok) { lista = await r.json(); guarda(KL, JSON.stringify(lista)); } } catch { /* sem internet: usa a lista guardada */ }
  const v = vozAtual(); if (!v || de === v.id + v.v) return; de = v.id + v.v; sons.forEach(u => URL.revokeObjectURL(u)); sons.clear();
  await Promise.all(FALAS.map(async f => { try { const r = await fetch(`/media/voz/${v.id}/${f}.mp3?v=${v.v}`); if (r.ok && de === v.id + v.v) sons.set(f, URL.createObjectURL(await r.blob())); } catch { de = ''; } }));
}
export function diz(f: Fala) { const u = vozAtual() && sons.get(f); if (!u) return; try { a ||= new Audio(); a.pause(); a.src = u; void a.play()?.catch(() => {}); } catch { /* o texto está na tela */ } }
