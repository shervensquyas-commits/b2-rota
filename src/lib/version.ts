import { useSyncExternalStore } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { cloudReady, supabase } from './sync';

// Versão instalada neste telemóvel (muda a cada publicação)
declare const __B2_BUILD__: string;
export const BUILD: string = __B2_BUILD__;

// O que mudou, em linguagem simples. A primeira é a mais recente. Mudar o id faz o aviso aparecer de novo.
export interface News { id: string; date: string; title: string; items: { i: string; t: string; d: string }[] }
export const NEWS: News[] = [
  { id: '2026-12-23-b', date: '2026-12-22', title: 'O B2 Rota entrou no clima de Natal', items: [
    { i: 'bot', t: 'O B2-Bot ganhou vida', d: 'No Início ele acena, aponta, faz sinal de paz, dança e conta como vai o seu dia. Toque nele, faça carinho passando o dedo de um lado para o outro, ou toque muitas vezes seguidas.' },
    { i: 'bell', t: 'Agora ele dá os recados', d: 'Resposta do suporte, chuva, lembrete, internet que caiu ou versão nova: o B2-Bot aparece no canto e conta. Com as notificações permitidas (Perfil), os recados chegam até com o app fechado.' },
    { i: 'box', t: 'Papai Noel passa na véspera', d: 'No dia 24 ele cruza a tela no trenó jogando presentes. Toque neles para abrir. Para ver antes, toque em Trenó no Início.' },
    { i: 'sparkle', t: 'Mascote de Papai Noel', d: 'Neve no Início, luzinhas e uma comemoração nova a cada entrega.' },
    { i: 'sun', t: 'Acenda as luzes', d: 'Toque nas luzinhas no alto do Início. Acendeu todas? Tem surpresa.' },
    { i: 'calendar', t: 'Uma cara nova em cada festa', d: 'Ano Novo, Carnaval, Páscoa, Festa Junina e outras. Veja todas em Perfil, Clima de festa. Dá para desligar ali também.' },
  ] },
  { id: '2026-12-22-d', date: '2026-12-22', title: 'Suas sugestões já estão no app', items: [
    { i: 'dollar', t: 'Cada pacote conta', d: 'Vários pacotes no mesmo endereço contam todos no ganho. Faltou algum? Em Entregas, toque no + ao lado do endereço, mesmo nas já entregues.' },
    { i: 'calendar', t: 'Feriado e dias que pagam mais', d: 'Defina quanto vale o pacote no feriado, na sexta ou numa data combinada: Perfil, Ganhos e divisão.' },
    { i: 'locate', t: 'Rota a partir de onde você está', d: 'A rota de hoje já começa na sua localização. Para refazer na hora, toque em “Refazer daqui”.' },
    { i: 'refresh', t: 'Terminou uma entrega? A rota se ajusta', d: 'O app vê onde você está e muda a ordem do que falta, só quando isso economiza tempo.' },
    { i: 'bell', t: 'Aviso quando estiver chegando', d: 'Som, vibração e um cartão na tela quando você chega perto da entrega, com o app aberto.' },
    { i: 'pin', t: 'Endereços conferidos', d: 'Cada endereço é comparado com 59 mil casas de Três Lagoas e corrigido se estava no lugar errado.' },
  ] },
];
const SEEN = 'b2-news';
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* */ } };
export const newsPending = () => get(SEEN) !== NEWS[0].id;
export const markNewsSeen = () => set(SEEN, NEWS[0].id);

// ---- atualização ------------------------------------------------------------
let ready = false; let applying = false; let reg: ServiceWorkerRegistration | undefined; let apply: ((r?: boolean) => Promise<void>) | null = null;
const subs = new Set<() => void>(); const ping = () => subs.forEach(f => f());
export const useApplying = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => applying, () => applying);
export const useUpdateReady = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => ready, () => ready);

/** A pessoa está a meio de alguma coisa? Então não recarrega: mostra a faixa e atualiza quando ela sair dali. */
function busy() {
  const h = location.hash;
  if (/^#rotas\/nav|\/(nova|editar|lista|despesa|etiqueta|ajuda)/.test(h)) return true;
  if (document.querySelector('.sheet-back')) return true;
  const a = document.activeElement as HTMLElement | null;
  return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
}
export async function applyUpdate() {
  if (applying) return; applying = true; ping();
  setTimeout(() => location.reload(), 6500); // se o telemóvel não recarregar sozinho
  await new Promise(r => setTimeout(r, 1300)); // deixa ver o mascote a avisar
  try { await apply?.(true); } catch { location.reload(); }
}
const tryApply = () => { if (ready && !applying && !busy()) void applyUpdate(); };

async function check() {
  if (!navigator.onLine) return;
  void reg?.update().catch(() => {});
  try {
    const r = await fetch('/version.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) return;
    const v = (await r.json())?.build as string; if (!v || v === BUILD) return;
    // há versão nova: se em 25 s o instalador normal não a apanhou, limpa a cópia antiga (uma vez por versão)
    setTimeout(async () => {
      if (ready || applying || get('b2-forced') === v || busy() || !navigator.onLine) return;
      set('b2-forced', v);
      try {
        for (const x of await navigator.serviceWorker?.getRegistrations?.() ?? []) await x.unregister();
        for (const k of await caches.keys()) if (k.includes('precache')) await caches.delete(k); // mapas guardados ficam
      } catch { /* */ }
      location.reload();
    }, 25000);
  } catch { /* sem rede */ }
}

export function startUpdates() {
  apply = registerSW({
    onNeedRefresh() { ready = true; ping(); setTimeout(tryApply, 1500); },
    onRegisteredSW(_u, r) { reg = r; },
  });
  setTimeout(check, 4000);
  setInterval(check, 10 * 60e3);
  setInterval(tryApply, 5000);
  addEventListener('hashchange', () => setTimeout(tryApply, 1200));
  addEventListener('online', () => void check());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void check(); });
}

/** Diz ao servidor que versão esta pessoa tem (o administrador vê no painel). */
export async function reportVersion() {
  if (!cloudReady || !supabase || get('b2-build-sent') === BUILD) return;
  const { data } = await supabase.auth.getSession(); if (!data.session) return;
  const { error } = await supabase.auth.updateUser({ data: { app_build: BUILD, app_build_at: new Date().toISOString() } });
  if (!error) set('b2-build-sent', BUILD);
}
