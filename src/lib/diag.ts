// Diagnóstico: o que o app estava a fazer quando algo falhou. Nunca guarda nomes, telefones, endereços nem posições.
import { all, getSession, type Delivery } from './db';
import { applyUpdate, BUILD } from './version';
import { geoPerm, fixNow } from './device';
import { reportError, syncNow, syncState } from './sync';
import { today } from './format';

export interface Passo { t: number; o: string }
export type Nivel = 'ok' | 'aviso' | 'ruim';
export interface Exame { k: string; nome: string; nivel: Nivel; txt: string; acao?: { t: string; fn: () => unknown } }
export interface Pacote { v: 1; problema: string; build: string; tela: string; exame: { k: string; nivel: Nivel; txt: string }[]; trilha: Passo[]; rede: string; memoria: string }

const KEY = 'b2-trilha', MAX = 40;
let trilha: Passo[] = (() => { try { return JSON.parse(localStorage.getItem(KEY) || '[]').slice(-MAX); } catch { return []; } })();
let guarda = 0;
export function passo(o: string) {
  const u = trilha[trilha.length - 1]; if (u?.o === o && Date.now() - u.t < 1500) return;
  trilha = [...trilha, { t: Date.now(), o: o.slice(0, 160) }].slice(-MAX);
  clearTimeout(guarda); guarda = window.setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(trilha)); } catch { /* */ } }, 400);
}
/** Só o nome da tela: o código da entrega e o resto ficam de fora. */
export const telaDe = (h = location.hash) => h.replace(/^#/, '').split('?')[0].split('/').slice(0, 2).map(x => x.replace(/[^a-z0-9]/gi, '').slice(0, 14)).join('/') || 'inicio';
/** Mensagem de erro sem números longos, e-mails nem o que vem depois de "?" num endereço da internet. */
export const limpa = (s: string) => s.replace(/\?[^\s'")]*/g, '').replace(/[\w.+-]+@[\w.-]+/g, '(e-mail)').replace(/-?\d{1,3}\.\d{4,}/g, '(ponto)').replace(/\d{5,}/g, '#').slice(0, 300);
export const linhas = (t: Passo[]) => t.map(p => `${new Date(p.t).toLocaleTimeString('pt-BR')} ${p.o}`).join('\n');
/** Guarda e manda o erro de tela ao administrador, com os passos que levaram até ele. */
export function quebrou(onde: string, e: unknown) {
  const er = e as any, msg = limpa(String(er?.message || e || 'erro'));
  if (/ResizeObserver loop|Script error\.?$|AbortError|The play\(\) request/i.test(msg)) return;
  passo('ERRO ' + onde + ': ' + msg);
  const pilha = String(er?.stack || '').split('\n').slice(1, 4).map(x => limpa(x.trim())).join(' < ');
  void reportError(onde, new Error(msg), `v${BUILD} · ${telaDe()} · ${pilha}\n${linhas(trilha.slice(-14))}`);
}

let ligado = false;
export function startDiag() {
  if (ligado) return; ligado = true;
  passo('abriu o app v' + BUILD);
  addEventListener('hashchange', () => passo('tela ' + telaDe()));
  addEventListener('online', () => passo('internet voltou')); addEventListener('offline', () => passo('ficou sem internet'));
  document.addEventListener('visibilitychange', () => passo(document.visibilityState === 'visible' ? 'voltou ao app' : 'saiu do app'));
  // só botões fixos do app (sem números), nunca linhas de lista, que têm nome e endereço de cliente
  document.addEventListener('click', e => {
    const b = (e.target as HTMLElement)?.closest?.('button,a.btn') as HTMLElement | null;
    if (!b || b.closest('.list,.pr-lista,.dl-item,.eprox,.rn-esc-l,.rn-aviso,.hits,.sugest,.pr,.li') || !b.matches('.btn,.iconbtn,.seg button,.barra button,.entradas button,.conv button')) return;
    const n = (b.getAttribute('aria-label') || b.textContent || '').replace(/\d+/g, '#').trim().slice(0, 32); if (n) passo('tocou ' + n);
  }, true);
  addEventListener('error', e => { if (e.error || e.message) quebrou('app', e.error || e.message); });
  addEventListener('unhandledrejection', e => quebrou('app', e.reason));
  const f0 = window.fetch.bind(window);
  window.fetch = async (i, o) => {
    const u = String(typeof i === 'string' ? i : (i as Request).url || i), t0 = Date.now();
    let nome = ''; try { const x = new URL(u, location.href); nome = x.host === location.host ? x.pathname : x.host; } catch { nome = '?'; }
    try { const r = await f0(i, o); if (!r.ok && r.status !== 404) passo(`rede ${nome} respondeu ${r.status}`); return r; }
    catch (e: any) { if (navigator.onLine) passo(`rede ${nome} falhou em ${Date.now() - t0} ms${e?.name === 'AbortError' ? ' (demorou)' : ''}`); throw e; }
  };
}

const tempo = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, n) => setTimeout(() => n(new Error('demorou')), ms))]);
type Teste = () => Promise<Omit<Exame, 'k'>>;
const TESTES: Record<string, Teste> = {
  net: async () => {
    const nome = 'Internet'; if (!navigator.onLine) return { nome, nivel: 'aviso', txt: 'Você está sem internet. A rota salva e as entregas continuam funcionando.' };
    const t = Date.now(); try { await tempo(fetch('/version.json?d=' + t, { cache: 'no-store' }), 8000); } catch { return { nome, nivel: 'ruim', txt: 'O sinal aparece, mas a internet não responde. Tente trocar de rede.' }; }
    const ms = Date.now() - t; return ms > 2500 ? { nome, nivel: 'aviso', txt: 'Está lenta agora. Ler foto e montar rota podem demorar.' } : { nome, nivel: 'ok', txt: 'Funcionando.' };
  },
  versao: async () => {
    const nome = 'Versão do app'; try { const j = await (await tempo(fetch('/version.json?v=' + Date.now(), { cache: 'no-store' }), 8000)).json(); if (j.build && j.build !== BUILD && BUILD !== 'dev') return { nome, nivel: 'ruim', txt: 'Tem uma versão mais nova, que pode já ter isso corrigido.', acao: { t: 'Atualizar agora', fn: () => applyUpdate() } }; } catch { return { nome, nivel: 'aviso', txt: 'Não deu para conferir sem internet.' }; }
    return { nome, nivel: 'ok', txt: 'É a mais nova.' };
  },
  sync: async () => {
    const nome = 'Dados na nuvem', s = syncState(); if (getSession()?.mode !== 'cloud') return { nome, nivel: 'aviso', txt: 'Os dados estão só neste aparelho. Entre na sua conta para guardar na nuvem.' };
    if (s.conflicts) return { nome, nivel: 'ruim', txt: `${s.conflicts} entrega(s) mudaram em dois celulares. Reveja no Perfil.`, acao: { t: 'Rever', fn: () => { location.hash = 'perfil/dados'; } } };
    if (s.failed || s.status === 'error') return { nome, nivel: 'ruim', txt: 'Algumas mudanças não subiram.', acao: { t: 'Enviar de novo', fn: () => syncNow() } };
    if (s.pending) return { nome, nivel: 'aviso', txt: `${s.pending} mudança(s) ainda esperando para subir.`, acao: { t: 'Enviar agora', fn: () => syncNow() } };
    return { nome, nivel: 'ok', txt: 'Tudo salvo.' };
  },
  gps: async () => {
    const nome = 'Localização', p = await geoPerm(); if (p === 'unsupported') return { nome, nivel: 'ruim', txt: 'Este aparelho não informa a localização.' };
    if (p === 'denied') return { nome, nivel: 'ruim', txt: 'Está bloqueada. Abra as configurações do celular, procure o B2 Rota (ou o navegador) e permita a localização.' };
    const f = await fixNow(7000, 5000); if (!f) return { nome, nivel: 'ruim', txt: 'O celular não achou sua posição. Vá para um lugar aberto e ligue a localização precisa.' };
    return f.acc > 60 ? { nome, nivel: 'aviso', txt: `Sinal fraco: erro de uns ${Math.round(f.acc)} m. Ligue a localização precisa.` } : { nome, nivel: 'ok', txt: `Boa, erro de uns ${Math.max(1, Math.round(f.acc))} m.` };
  },
  pontos: async () => {
    const nome = 'Endereços de hoje', l = (await all<Delivery>('delivery')).filter(d => d.date === today() && d.status === 'pendente'), sem = l.filter(d => d.lat == null).length, ap = l.filter(d => d.lat != null && (d.geo === 'rua' || d.geo === 'cep')).length;
    const acao = { t: 'Ver entregas', fn: () => { location.hash = 'entregas'; } };
    if (!l.length) return { nome, nivel: 'ok', txt: 'Nenhuma entrega pendente hoje.' };
    if (sem) return { nome, nivel: 'ruim', txt: `${sem} de ${l.length} sem ponto no mapa. Elas ficam fora da rota até você marcar o lugar.`, acao };
    if (ap) return { nome, nivel: 'aviso', txt: `${ap} de ${l.length} com ponto aproximado (meio da rua). Confira no mapa.`, acao };
    return { nome, nivel: 'ok', txt: `${l.length} no mapa.` };
  },
  ruas: async () => {
    const nome = 'Cálculo de ruas'; if (!navigator.onLine) return { nome, nivel: 'aviso', txt: 'Sem internet a ordem é calculada em linha reta.' };
    try { const r = await tempo(fetch('https://router.project-osrm.org/route/v1/driving/-51.7007,-20.7849;-51.7036,-20.7862?overview=false'), 9000); if (r.ok) return { nome, nivel: 'ok', txt: 'Funcionando.' }; } catch { /* */ }
    return { nome, nivel: 'aviso', txt: 'O serviço principal está fora. O app usa o reserva sozinho.' };
  },
  ia: async () => {
    const nome = 'Leitura de fotos'; if (!navigator.onLine) return { nome, nivel: 'aviso', txt: 'Sem internet a leitura é bem mais fraca. Espere o sinal voltar ou digite.' };
    try { const j = await (await tempo(fetch('/api/assistant'), 12000)).json(); if (j.ai) return { nome, nivel: 'ok', txt: 'A leitura está no ar.' }; } catch { /* */ }
    return { nome, nivel: 'ruim', txt: 'A leitura está fora do ar agora. Tente em alguns minutos ou digite o endereço.' };
  },
  espaco: async () => {
    const nome = 'Memória do celular'; try { const e = await navigator.storage.estimate(), l = (e.quota || 0) - (e.usage || 0); if (e.quota && l < 60e6) return { nome, nivel: 'ruim', txt: 'O celular está quase cheio. Apague vídeos ou apps para o B2 Rota guardar os dados.' }; } catch { return { nome, nivel: 'ok', txt: 'Sem problema aparente.' }; }
    return { nome, nivel: 'ok', txt: 'Tem espaço.' };
  },
  erros: async () => {
    const n = trilha.filter(p => p.o.startsWith('ERRO') && Date.now() - p.t < 864e5).length, nome = 'Erros guardados';
    return n ? { nome, nivel: 'aviso', txt: `O app registrou ${n} erro(s) nas últimas 24 horas. Vão junto quando você enviar.` } : { nome, nivel: 'ok', txt: 'Nenhum nas últimas 24 horas.' };
  },
};
/** Faz os testes um a um e avisa a cada resultado, para a pessoa ver acontecer. */
export async function examinar(ks: string[], cada: (e: Exame) => void): Promise<Exame[]> {
  const r: Exame[] = [];
  for (const k of ks) { let e: Exame; try { e = { k, ...(await TESTES[k]()) }; } catch { e = { k, nome: k, nivel: 'aviso', txt: 'Não deu para conferir.' }; } r.push(e); cada(e); }
  return r;
}
export function pacote(problema: string, exame: Exame[]): Pacote {
  const c = (navigator as any).connection;
  return { v: 1, problema, build: BUILD, tela: [...trilha].reverse().find(p => p.o.startsWith('tela ') && p.o !== 'tela perfil/ajuda')?.o.slice(5) || 'inicio', exame: exame.map(({ k, nivel, txt }) => ({ k, nivel, txt })), trilha: trilha.slice(-30), rede: navigator.onLine ? c?.effectiveType || 'ligada' : 'sem internet', memoria: String((navigator as any).deviceMemory || '?') + ' GB' };
}
export const lerPacote = (s?: string | null): Pacote | null => { try { const j = JSON.parse(s || ''); return j?.v === 1 ? j : null; } catch { return null; } };
