import { useSyncExternalStore } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { cloudReady, supabase } from './sync';
import { judgeBuild, type Verdict } from './versionCore';

// Versão instalada neste celular (muda a cada publicação)
declare const __B2_BUILD__: string;
export const BUILD: string = __B2_BUILD__;

// O que mudou, em linguagem simples. A primeira é a mais recente. Mudar o id faz o aviso aparecer de novo.
export interface News { id: string; date: string; title: string; items: { i: string; t: string; d: string }[] }
export const NEWS: News[] = [
  { id: '2027-01-02-duvidas', date: '2027-01-02', title: 'Aprenda sem complicação', items: [
    { i: 'play', t: 'Passo a passo com as telas de verdade', d: 'Mostra onde tocar. Está em Perfil, em “Como usar o app”.' },
    { i: 'search', t: 'Dúvidas com busca', d: 'Respostas curtas, com os nomes certos dos botões.' },
    { i: 'undo', t: 'Marcou errado?', d: 'Agora “Entregue” e “Não deu” têm Desfazer logo depois.' },
  ] },
  { id: '2027-01-02-pagamento', date: '2027-01-02', title: 'O pagamento veio certo?', items: [
    { i: 'wallet', t: 'Confira em segundos', d: 'Escreva quanto caiu. O app compara com o que vocês entregaram e diz se falta.' },
    { i: 'alert', t: 'Ele procura o motivo', d: 'Mostra se a diferença é um dia que não entrou ou pacotes sem marcar.' },
    { i: 'send', t: 'Resumo pronto', d: 'Dia por dia, para mandar a quem paga. Sem nome nem endereço de cliente.' },
  ] },
  { id: '2027-01-02-caminho', date: '2027-01-02', title: 'Voz nova no caminho', items: [
    { i: 'volume', t: 'Mais natural', d: 'A navegação do app agora fala com a mesma voz do B2-Bot. O nome da rua aparece na tela.' },
    { i: 'wifiOff', t: 'Funciona sem internet', d: 'As falas ficam guardadas no celular.' },
  ] },
  { id: '2027-01-02-livre', date: '2027-01-02', title: 'Fale do seu jeito', items: [
    { i: 'mic', t: 'Várias coisas de uma vez', d: '“Entreguei essa, a próxima deixa para amanhã e coloquei 50 de gasolina.” Você vê a lista e toca em Sim uma vez só.' },
    { i: 'chat', t: 'Ele lembra da conversa', d: 'Errou a casa? Diga “não, era o 30”. Ele desfaz e acerta.' },
    { i: 'dollar', t: 'Gastos, telefone e entrega nova', d: 'Dá para lançar gasolina, corrigir número ou telefone e juntar uma entrega só falando.' },
    { i: 'bars', t: 'Pergunte os seus números', d: '“Quanto ganhei essa semana?” “Quantas entreguei ontem?”' },
  ] },
  { id: '2027-01-01-voz', date: '2027-01-01', title: 'Agora é só falar', items: [
    { i: 'mic', t: 'Fale com o B2-Bot', d: 'Toque no microfone e diga “entreguei, recebeu a vizinha” ou “não tinha ninguém, deixa para amanhã”. Ele mostra antes e você confirma.' },
    { i: 'send', t: 'Ele ajuda no resto', d: '“Avisa que vou atrasar 20 minutos”, “deixa o Centro por último”, “anota que o portão é azul”, “quantas faltam?”.' },
    { i: 'list', t: 'Você vê cada passo', d: 'Ao ler a lista ou montar a rota, o app mostra o que está fazendo. Se tiver fila, ele diz quanto falta.' },
    { i: 'home', t: 'Memória e fechamento', d: 'O app lembra das casas onde vocês já entregaram e fecha o dia com você numa tela só.' },
  ] },
  { id: '2027-01-01-memoria', date: '2027-01-01', title: 'O app agora lembra das casas', items: [
    { i: 'home', t: 'Memória de endereço', d: 'Antes de chegar, ele mostra se vocês já entregaram ali, a que horas, e se costuma não ter ninguém.' },
    { i: 'edit', t: 'Deixe uma dica', d: 'Ao marcar Entregue ou Não deu, anote “portão azul” ou “tem cachorro”. Aparece na próxima entrega na mesma casa.' },
    { i: 'flag', t: 'Fechar o dia', d: 'No fim da rota, uma tela só: o que ficou sem marcar, o que volta para a base e quanto sobrou.' },
    { i: 'calendar', t: 'Dias que ficaram abertos', d: 'No Início aparece o que não foi marcado em outros dias. Confirme e o ganho entra no dia certo.' },
  ] },
  { id: '2027-01-01-fechar', date: '2027-01-01', title: 'Feche os dias que ficaram abertos', items: [
    { i: 'calendar', t: 'Esqueceu de marcar?', d: 'No Início aparece quantas entregas de outros dias ficaram sem marcar. Toque, confira e confirme todas de uma vez.' },
    { i: 'dollar', t: 'O ganho fica certo', d: 'O que você confirmar como entregue entra no Financeiro do dia certo.' },
    { i: 'check', t: 'Repetidas', d: 'Se a mesma entrega já foi feita em outro dia, o app avisa e você tira da lista num toque.' },
  ] },
  { id: '2026-12-27-certo', date: '2026-12-27', title: 'Erros corrigidos', items: [
    { i: 'check', t: 'A tela Entregas abre sempre', d: 'Ela fechava com erro quando um endereço estava sem número e sem ponto no mapa. Já foi corrigido.' },
    { i: 'phone', t: 'iPhone mais firme', d: 'Ao voltar de outro app durante a leitura da lista, o app continua de onde parou.' },
    { i: 'route', t: 'Otimizar sem pedir de novo', d: 'Se a lista mudar no meio da conta, o app refaz sozinho.' },
    { i: 'nav', t: 'Número da casa sempre visível', d: 'Nas listas ele não é mais cortado, e na navegação aparece grande. E quem usa sempre o Waze ganha o botão grande para ele.' },
  ] },
  { id: '2026-12-25-novo', date: '2026-12-25', title: 'O B2 Rota está de cara nova', items: [
    { i: 'sparkle', t: 'Telas novas', d: 'Início, rota, entregas e navegação ficaram mais fáceis de usar. Prefere o jeito antigo? Perfil → Visual do app.' },
    { i: 'send', t: 'Avise o cliente antes de chegar', d: 'Na rota, toque em Avisar: o WhatsApp abre com a mensagem e o horário prontos. É só enviar.' },
    { i: 'box', t: 'Ache o pacote na hora', d: 'Em Carregar, marque onde cada pacote ficou no carro. Na porta o app mostra o número e o lugar.' },
    { i: 'chat', t: 'Deu problema? Conta pro B2-Bot', d: 'Perfil → Problemas e sugestões. Ele examina o app na hora e tenta resolver com você.' },
  ] },
  { id: '2026-12-25-gps', date: '2026-12-25', title: 'Navegação que aguenta GPS ruim', items: [
    { i: 'nav', t: 'Não fecha mais sozinha', d: 'Se o sinal falhar, a navegação continua aberta, mostra a última posição boa e avisa que o GPS está fraco.' },
    { i: 'route', t: 'Saiu do caminho? Sem susto', d: 'O app só procura outro caminho quando você saiu mesmo da rua, e o atual fica na tela até o novo chegar.' },
    { i: 'pin', t: '"Chegou" na hora certa', d: 'O aviso só aparece com o GPS exato. Se o ponto do endereço for aproximado, ele diz para procurar o número.' },
  ] },
  { id: '2026-12-24-vivo', date: '2026-12-24', title: 'Rota firme, rua nova e ajuda ao vivo', items: [
    { i: 'route', t: 'Sua rota fica como está', d: 'Antes o app mudava a ordem a cada entrega e isso bagunçou rotas. Agora a ordem só muda quando você toca em refazer.' },
    { i: 'edit', t: 'A sua ordem vale', d: 'Mudou a ordem à mão? Ela é mantida ao iniciar a rota. Entregas novas vão para o fim da lista.' },
    { i: 'locate', t: 'GPS mais exato', d: 'A rota só começa da sua posição quando o GPS está bom. Para acertar a porta de um cliente também.' },
    { i: 'car', t: 'Garagem 3D', d: 'Carro, van ou moto com a cara do B2. Gire com o dedo e toque numa parte para conferir o checklist. Fica no Início.' },
    { i: 'home', t: 'A rua do dia', d: 'No Início, seu veículo avança uma casa a cada entrega, com o B2-Bot a bordo. De noite as luzes acendem.' },
    { i: 'locate', t: 'Ajuda ao vivo, se você quiser', d: 'O suporte pode mandar um convite para acompanhar sua rota. Só começa se você aceitar, e dá para parar a qualquer hora.' },
    { i: 'refresh', t: 'Sem atualizar no meio da rua', d: 'O app espera você terminar a rota para instalar uma versão nova.' },
  ] },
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
let ready = false; let applying = false; let reg: ServiceWorkerRegistration | undefined;
const subs = new Set<() => void>(); const ping = () => subs.forEach(f => f());
export const useApplying = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => applying, () => applying);
export const useUpdateReady = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => ready, () => ready);

/** A pessoa está a meio de alguma coisa? Então não recarrega: mostra a faixa e atualiza quando ela sair dali. */
const ROUTE = 'b2-rota-ate', ROUTE_MS = 90 * 60e3;
/** Na rua: navegou ou tratou uma entrega há menos de hora e meia e ainda falta entregar. O app não se recarrega nesse tempo. */
export const setOnRoute = (on: boolean) => { try { on ? localStorage.setItem(ROUTE, String(Date.now() + ROUTE_MS)) : localStorage.removeItem(ROUTE); } catch { /* */ } };
export const onRoute = () => { const left = +(get(ROUTE) || 0) - Date.now(); return left > 0 && left <= ROUTE_MS; };
export function busy() {
  if (onRoute()) return true;
  const h = location.hash;
  if (/^#rotas\/nav|\/(nova|editar|lista|despesa|etiqueta|ajuda)/.test(h)) return true;
  if (document.querySelector('.sheet-back')) return true;
  const a = document.activeElement as HTMLElement | null;
  return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
}
// ready: há um pacote em espera, identificado e confirmado pelo servidor como mais novo (ver versionCore.ts).
// stuck: há versão nova mas não um pacote que sirva. O app continua como está e a pessoa pode tentar de novo.
// Nada aqui retira o service worker, a cópia do app ou dados: sem rede, o entregador ficaria sem app.
let stuck = false; let later = 0; let readyAt = 0; let verifiedCurrent = false;
// Uma breve oportunidade de escolher Atualizar agora; a instalação automática continua.
const AUTO_GRACE_MS = 5000;
export const useUpdateCurrent = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => verifiedCurrent, () => false);
const setCurrent = (v: boolean) => { if (verifiedCurrent !== v) { verifiedCurrent = v; ping(); } };
export const useUpdateStuck = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => stuck, () => stuck);
const show = (r: boolean, s: boolean) => { if (ready !== r || stuck !== s) { if (r && !ready) readyAt = busy() ? 0 : Date.now(); ready = r; stuck = s; ping(); } };

/** O que o servidor tem agora; null = não deu para saber (sem rede, resposta estranha). */
type OnServer = { build: string; verdict: Verdict } | null;
async function onServer(): Promise<OnServer> {
  if (!navigator.onLine) return null;
  const stop = new AbortController(); const t = setTimeout(() => stop.abort(), 5000);
  try {
    const r = await fetch('/version.json?t=' + Date.now(), { cache: 'no-store', signal: stop.signal }); if (!r.ok) return null;
    const v = await r.json();
    return { build: String(v?.build || ''), verdict: judgeBuild(BUILD, v) };
  } catch { return null; } finally { clearTimeout(t); }
}

/** Pergunta ao próprio pacote em espera que versão é (sw-build-*.js, ver vite.config.ts). Os antigos não respondem: null. */
const identify = (w: ServiceWorker) => new Promise<{ build?: unknown } | null>(done => {
  const c = new MessageChannel();
  const end = (v: { build?: unknown } | null) => { clearTimeout(t); c.port1.close(); done(v); };
  const t = setTimeout(() => end(null), 3000);
  c.port1.onmessage = e => end(e.data);
  w.postMessage({ type: 'B2_BUILD' }, [c.port2]);
});

/** O que o servidor diz e o pacote em espera, este só se ambos disserem agora a mesma versão, mais nova que esta. */
async function look(): Promise<{ server: OnServer; worker: ServiceWorker | null }> {
  let server: OnServer = null;
  try {
    const r = reg || await navigator.serviceWorker?.getRegistration?.(), w = r?.waiting;
    const id = w ? await identify(w) : null;
    server = await onServer(); // por último, para ser a resposta mais recente
    if (w && r?.waiting === w && server?.verdict === 'nova' && judgeBuild(BUILD, id) === 'nova' && id?.build === server.build) return { server, worker: w };
  } catch { /* não serve */ }
  return { server, worker: null };
}
/** Não há pacote que sirva. Se há mesmo versão nova, dá 25 s ao instalador e volta a pedir; só depois avisa. */
function missing(server: OnServer, late = false) {
  if (server?.verdict !== 'nova') return show(false, !server && stuck);
  show(false, stuck || late);
  if (!stuck && !later) { later = 1; setTimeout(() => { later = 0; void check(true); }, 25000); }
}

let checking = false;
/** Nunca a meio de uma rota ou formulário, nem a pedido: `ready` fica e a atualização entra quando a pessoa sair dali. */
export async function applyUpdate() {
  if (applying || checking || !ready || busy()) return; checking = true;
  try {
    const first = await look(); if (!first.worker) return missing(first.server);
    if (busy()) return;
    applying = true; ping();
    await new Promise(r => setTimeout(r, 1300)); // deixa ver o mascote a avisar
    const { server, worker: w } = await look(); // outra vez: a rede, o servidor ou o pacote podem ter mudado
    if (!w) { applying = false; ping(); return missing(server); }
    if (busy()) { applying = false; ping(); return; } // começou a rota durante o aviso
    // fala com este pacote e não com "o que estiver à espera": se foi trocado entretanto, nada acontece
    w.postMessage({ type: 'SKIP_WAITING' });
    const finish = () => { // se o celular não recarregar sozinho; só recarrega se este pacote entrou mesmo
      const inUse = w.state === 'activating' || w.state === 'activated';
      if (inUse && !busy()) return location.reload();
      applying = false; ping(); show(false, !inUse);
      if (inUse) setTimeout(finish, 5000); // já entrou: recarrega quando a pessoa sair da rota
    };
    setTimeout(finish, 6500);
  } finally { checking = false; }
}
const tryApply = () => { if (!ready || applying) return; if (busy()) { readyAt = 0; return; } if (!readyAt) readyAt = Date.now(); if (Date.now() - readyAt >= AUTO_GRACE_MS) void applyUpdate(); };

async function check(late = false) {
  setCurrent(false);
  if (!navigator.onLine) { show(false, stuck); return; }
  void reg?.update().catch(() => {}); // pede outra vez o pacote; quando acabar de instalar, onNeedRefresh avisa
  const { server, worker } = await look();
  setCurrent(server?.verdict === 'mesma' && !applying);
  if (applying || checking) return;
  if (!server) { show(false, stuck); return; } // sem confirmação não oferece ação
  if (!worker) return missing(server, late);
  const had = ready; show(true, false);
  if (!had) setTimeout(tryApply, AUTO_GRACE_MS);
}
/** "Tentar de novo": só volta a pedir o pacote. Não recarrega nem apaga nada, e sem internet não faz nada. */
export async function retryUpdate() {
  await Promise.all([check(true), new Promise(r => setTimeout(r, 1500))]); // o mínimo para se ver que tentou
}

export function startUpdates() {
  registerSW({ // a função devolvida não é usada: ativaria qualquer pacote em espera, sem o identificar
    onNeedRefresh() { void check(); },
    onRegisteredSW(_u, r) { reg = r; },
  });
  setTimeout(() => void check(), 4000);
  setInterval(() => void check(), 10 * 60e3);
  setInterval(tryApply, 5000);
  addEventListener('hashchange', () => setTimeout(tryApply, 1200));
  addEventListener('online', () => void check());
  addEventListener('offline', () => { setCurrent(false); if (!applying) show(false, stuck); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void check(); });
}

/** Diz ao servidor que versão esta pessoa tem (o administrador vê no painel). */
export async function reportVersion() {
  if (!cloudReady || !supabase || get('b2-build-sent') === BUILD) return;
  const { data } = await supabase.auth.getSession(); if (!data.session) return;
  const { error } = await supabase.auth.updateUser({ data: { app_build: BUILD, app_build_at: new Date().toISOString() } });
  if (!error) set('b2-build-sent', BUILD);
}
