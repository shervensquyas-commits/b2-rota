import { useEffect, useMemo, useRef, useState } from 'react';
import { payFor, period, periodMonth, periodToday, periodWeek, unitsOf } from '../lib/calc';
import { continua, corrige, ehNao, ehSim, entende, querDesfazer, reordena, TELAS, validaPedidos, type Cat, type Cmd, type Leitura } from '../lib/comando';
import { all, db, getSession, patch, patchMany, remove, save, type Delivery, type Expense } from '../lib/db';
import { addDays, brl, fmtPhone, num, telLink, tomorrow, waLink } from '../lib/format';
import { navLinks } from '../lib/geo';
import { geocodeMissing, procuraDeNovo } from '../lib/geoFix';
import { liveWhy } from '../lib/live';
import { marcaEntregue, marcaNaoDeu } from '../lib/marcar';
import { setManual } from '../lib/optimize';
import { ouve, podeOuvir, type Escuta, type Ouvido } from '../lib/ouvir';
import { temZap, textoAviso } from '../lib/recado';
import { go, toast, type Data } from '../lib/store';
import { today } from '../lib/format';
import { acorda, cala, diz, escolheVoz, prepara, vozAtual, vozes } from '../lib/voz';
import { Bot } from './Bot';
import { addrLine } from './DeliveryParts';
import { Etapas } from './Etapas';
import { Icon } from './Icon';
import { celebrate } from './MascotFX';
import { Sheet } from './ui';

export const abreAjudante = (fala = true) => window.dispatchEvent(new CustomEvent('b2-falar', { detail: fala }));
type Fase = 'pronto' | 'ouvindo' | 'gravando' | 'pensando' | 'confirma' | 'resposta';
const EXEMPLOS = ['Entreguei essa, a próxima deixa para amanhã', 'Coloquei 50 reais de gasolina', 'Não tinha ninguém, avisa o cliente', 'Anota que o portão é azul', 'Quanto ganhei essa semana?', 'Deixa o Centro por último'];
const GASTO: Record<Cat, string> = { combustivel: 'Combustível', manutencao: 'Manutenção', estacionamento: 'Estacionamento', alimentacao: 'Alimentação', perda: 'Perda', outros: 'Outros' };
const CAMPO = { numero: 'number', telefone: 'phone', complemento: 'complement', rua: 'street', bairro: 'district', cliente: 'customer' } as const, NOME = { numero: 'Número', telefone: 'Telefone', complemento: 'Complemento', rua: 'Rua', bairro: 'Bairro', cliente: 'Cliente' };
const ICONE: Partial<Record<Cmd['acao'], string>> = { entregue: 'check', naodeu: 'x', dica: 'home', avisar: 'chat', waze: 'pin', ligar: 'phone', ordem: 'list', gasto: 'dollar', corrigir: 'edit', nova: 'plus', desfazer: 'undo', refazer: 'refresh' };
const INFO = ['faltam', 'resumo', 'proxima'], FORA = ['avisar', 'waze', 'ligar'], TELA = ['abrir', 'fechar', 'refazer'];
/** O que acabou de ser dito. Vale 10 minutos, só na memória: serve para "essa", "a outra", "não, era o 30". */
interface Antes { texto: string; cmds: Cmd[]; feito: boolean; em: number; ids: string[] }

/** Falar com o B2-Bot para ele fazer. Nada muda sem a pessoa tocar em Sim. */
export function Ajudante({ data }: { data: Data }) {
  const [open, setOpen] = useState(false), [fase, setFase] = useState<Fase>('pronto'), [vivo, setVivo] = useState(''), [q, setQ] = useState(''), [msg, setMsg] = useState(''), [cmds, setCmds] = useState<Cmd[]>([]), [fila, setFila] = useState<{ ate: number; dia?: boolean } | null>(null), [voz, setVoz] = useState(vozAtual), [busy, setBusy] = useState(false);
  const escuta = useRef<Escuta | null>(null), vez = useRef(0), antes = useRef<Antes | null>(null), dito = useRef(''), volta = useRef<(() => Promise<void>) | null>(null), espera = useRef<Cmd[]>([]), perguntas = useRef<Cmd[]>([]);
  const l = useMemo(() => data.deliveries.filter(d => d.date === today() && d.status === 'pendente').sort((a, b) => (a.trip ?? 99) - (b.trip ?? 99) || (a.seq ?? 999) - (b.seq ?? 999)), [data.deliveries]), ref = useRef(l); ref.current = l; const dados = useRef(data); dados.current = data;
  const limpa = () => { vez.current++; escuta.current?.cancela(); escuta.current = null; setFila(null); setCmds([]); setMsg(''); setVivo(''); };
  const fecha = () => { limpa(); espera.current = []; cala(); setOpen(false); setFase('pronto'); };
  const ouvir = () => {
    limpa(); acorda(); if (!podeOuvir()) { setFase('resposta'); setMsg('Este celular não deixa o app ouvir. Escreva o pedido aqui embaixo.'); return; }
    const n = vez.current; setFase('ouvindo'); escuta.current = ouve(t => { if (n === vez.current) setVivo(t); }, r => { if (n === vez.current) void chegou(r, n); }, () => { if (n === vez.current) setFase('gravando'); });
  };
  useEffect(() => { if (open) void prepara().then(() => setVoz(vozAtual())); }, [open]);
  // próxima voz da lista; depois da última, sem voz
  const trocaVoz = () => { const l = vozes(), i = voz ? l.findIndex(x => x.id === voz.id) : -1, p = l[i + 1] || null; acorda(); escolheVoz(p?.id || null); setVoz(p); if (p) void prepara().then(() => { if (vozAtual()?.id === p.id) diz('feito2'); }); };
  const ouvirJa = useRef(ouvir); ouvirJa.current = ouvir;
  useEffect(() => { const f = (e: Event) => { setOpen(true); if ((e as CustomEvent).detail !== false) ouvirJa.current(); else { limpa(); setFase('pronto'); } }; addEventListener('b2-falar', f); return () => removeEventListener('b2-falar', f); }, []);
  useEffect(() => { const f = () => { if (document.hidden) escuta.current?.cancela(); }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);

  const responde = (t: string, f?: Parameters<typeof diz>[0]) => { setMsg(t); setFase('resposta'); if (f) diz(f); };
  const chegou = async (r: Ouvido, n: number) => {
    escuta.current = null;
    if ('erro' in r) return responde(r.erro === 'permissao' ? 'O microfone está bloqueado. Libere nas permissões do app, ou escreva o pedido.' : r.erro === 'sem' ? 'Sem internet não consigo ouvir. Escreva o pedido: os mais comuns eu entendo mesmo assim.' : 'Não ouvi nada. Toque no microfone e fale de novo.', r.erro === 'nada' ? 'repete' : undefined);
    if ('texto' in r) { setVivo(r.texto); await pede(r.texto, n); } else await pelaIA('', r.audio, n);
  };
  const aplica = (x: Leitura) => { if (!x) return false; if ('erro' in x) { responde(x.erro, /mais de uma/.test(x.erro) ? 'qual' : undefined); return true; } propoe([x.cmd]); return true; };
  const atual = () => antes.current && Date.now() - antes.current.em < 10 * 60e3 ? antes.current : null;
  /** Pendentes de hoje, mais as que ela marcou agora há pouco (para "anota que o portão dessa é azul"). */
  const paradas = () => { const a = atual(), l = ref.current; return [...l, ...(a?.ids || []).filter(i => !l.some(x => x.id === i)).map(i => dados.current.deliveries.find(x => x.id === i)).filter(Boolean) as Delivery[]]; };
  const pede = async (t: string, n = vez.current) => {
    dito.current = t; const a = atual();
    // responder por voz ao cartão que está na tela
    if (espera.current.length && a && !a.feito) { if (ehSim(t)) return FORA.includes(espera.current[0].acao) ? mostra(espera.current) : sim(espera.current); if (ehNao(t)) return nao(); }
    const li = ref.current, k = a && corrige(t, a.cmds, a.feito, li); if (k) return propoe(k);
    const x = a && continua(t) ? null : entende(t, li);
    // logo depois de marcar, a dica é da casa onde ela ainda está
    if (x && 'cmd' in x && x.cmd.acao === 'dica' && a?.feito && a.ids.length && Date.now() - a.em < 3 * 60e3 && !/\b(pr[oó]xima|seguinte)\b/i.test(t)) return propoe([{ ...x.cmd, ids: a.ids }]);
    if (!aplica(x)) await pelaIA(t, '', n);
  };
  const pelaIA = async (texto: string, audio: string, n: number) => {
    setFase('pensando'); setMsg(audio ? 'Ouvindo a sua gravação' : 'Entendendo o pedido');
    if (!navigator.onLine) return responde('Sem internet agora. Peça uma coisa de cada vez, como “entreguei” ou “não tinha ninguém”, que eu entendo mesmo assim.');
    const li = paradas(), pend = ref.current.length, a = atual(), pos = (c: Cmd) => { const { ids, ...r } = c as Cmd & { ids?: string[] }; return ids ? { ...r, paradas: [...new Set(ids.map(i => li.findIndex(x => x.id === i) + 1).filter(Boolean))] } : r; };
    const corpo = JSON.stringify({ v: 2, texto, audio, paradas: li.map((d, i) => ({ rua: d.street, numero: d.number, bairro: d.district, ...(i >= pend ? { feita: true } : {}) })), antes: a ? { texto: a.texto, feito: a.feito, pedidos: a.cmds.map(pos) } : undefined });
    try {
      for (let k = 0; k < 3; k++) {
        const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 25000);
        const r = await fetch('/api/agir', { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json' }, body: corpo }).finally(() => clearTimeout(tm)); if (n !== vez.current) return;
        if (r.status === 429) { const j = await r.json().catch(() => ({})), s = Number(j.espera) || 10; if (j.dia) return responde('Hoje já usei toda a minha conversa com a IA; ela volta de madrugada. Os pedidos simples e os botões continuam funcionando.'); if (s > 30) break; setFila({ ate: Date.now() + s * 1000 }); await new Promise(f => setTimeout(f, s * 1000)); setFila(null); if (n !== vez.current) return; continue; }
        if (!r.ok) break;
        const j = await r.json(), ouvi = typeof j.ouvi === 'string' ? j.ouvi.slice(0, 300) : ''; if (ouvi) { setVivo(ouvi); dito.current = ouvi; if (espera.current.length && (ehSim(ouvi) || ehNao(ouvi))) return void pede(ouvi, n); const k = a && corrige(ouvi, a.cmds, a.feito, ref.current); if (k) return propoe(k); if (!(a && continua(ouvi)) && aplica(entende(ouvi, ref.current))) return; }
        const c = validaPedidos(j, li); if (c && 'erro' in c) return responde(c.erro, 'repete'); if (c) {
          // a IA só desfaz o que já foi feito, e só se ela falou em corrigir
          const cs = c.cmds.filter(x => x.acao !== 'desfazer' || (a?.feito && querDesfazer(texto || ouvi)));
          return cs.length ? propoe(cs) : responde('Não peguei qual era a certa. Diga o número da casa.', 'qual');
        }
        if (texto || ouvi) { window.dispatchEvent(new CustomEvent('b2-ask', { detail: texto || ouvi })); return fecha(); }
        break;
      }
    } catch { /* cai na mensagem */ }
    if (n === vez.current) responde('Não entendi direito. Pode dizer de outro jeito?', 'repete');
  };

  const de = (c: Cmd) => 'ids' in c ? c.ids.map(i => dados.current.deliveries.find(d => d.id === i)).filter(Boolean) as Delivery[] : [];
  /** Perguntas: responde na hora, não há nada para confirmar. */
  const informa = (c: Cmd): string => {
    const l = ref.current, D = dados.current, hoje = periodToday(D);
    if (c.acao === 'faltam') return l.length ? `Faltam ${l.length} ${l.length === 1 ? 'entrega' : 'entregas'}. Você já fez ${hoje.delivered}.` : `Não falta nenhuma. Você fez ${hoje.delivered} hoje.`;
    if (c.acao === 'proxima') { const d = de(c)[0]; return d ? [addrLine(d), d.district, d.customer].filter(Boolean).join(' · ') : 'Não há próxima.'; }
    if (c.acao !== 'resumo') return '';
    const on = addDays(today(), -1), p = c.periodo === 'semana' ? periodWeek(D) : c.periodo === 'mes' ? periodMonth(D) : c.periodo === 'ontem' ? period(on, on, D) : hoje, q = { hoje: 'Hoje', ontem: 'Ontem', semana: 'Nesta semana', mes: 'Neste mês' }[c.periodo];
    if (c.foco === 'entregas') return `${q}: ${p.delivered} ${p.delivered === 1 ? 'entregue' : 'entregues'}${p.failed ? ` e ${p.failed} que não ${p.failed === 1 ? 'deu' : 'deram'}` : ''}.`;
    // gasolina: o que foi pago no posto, não a estimativa pelos km
    if (c.foco === 'gasto') { const es = D.expenses.filter(e => e.date >= p.from && e.date <= p.to && (!c.cat || e.cat === c.cat)), v = es.reduce((s, e) => s + e.amount, 0); return es.length ? `${q}: ${brl(v)} em ${c.cat ? GASTO[c.cat].toLowerCase() : 'despesas'}, em ${es.length} ${es.length === 1 ? 'lançamento' : 'lançamentos'}.` : `${q} não tem ${c.cat ? GASTO[c.cat].toLowerCase() : 'despesa'} lançad${c.cat === 'combustivel' || c.cat === 'estacionamento' ? 'o' : 'a'}.`; }
    return `${q}: ${brl(p.revenue)} de ganho e ${brl(p.profit)} de lucro, em ${p.delivered} ${p.delivered === 1 ? 'entrega' : 'entregas'}.`;
  };
  const idsDe = (cs: Cmd[]) => { const c = [...cs].reverse().find(x => 'ids' in x && x.acao !== 'ordem'); return c && 'ids' in c ? c.ids : []; };
  const lembra = (cs: Cmd[], feito: boolean) => { antes.current = { texto: dito.current, cmds: cs, feito, em: Date.now(), ids: idsDe(cs) }; };
  const mostra = (cs: Cmd[]) => { espera.current = cs; setCmds(cs); setFase('confirma'); };
  const propoe = (todos: Cmd[]) => {
    // primeiro o que se faz no app, depois o que sai dele, por fim trocar de tela
    const peso = (c: Cmd) => TELA.includes(c.acao) ? 2 : FORA.includes(c.acao) ? 1 : 0, cs = todos.filter(c => !INFO.includes(c.acao)).sort((a, b) => peso(a) - peso(b)); perguntas.current = cs.length ? todos.filter(c => INFO.includes(c.acao) && c.acao !== 'proxima') : [];
    if (!cs.length) { const t = todos.map(informa).join(' '); lembra(todos, true); espera.current = []; return responde(t, todos[0].acao === 'proxima' ? 'proxima' : 'numeros'); }
    const c = cs[0];
    if (cs.length === 1 && c.acao === 'recebi') { fecha(); return go('financeiro/pagamento' + (c.valor ? `/${c.valor}` : '')); } // a conferência é que grava
    if (cs.length === 1 && c.acao === 'fechar') { fecha(); return go('inicio/fechar'); }
    if (cs.length === 1 && c.acao === 'abrir') { fecha(); return go(TELAS[c.tela]); }
    if (c.acao === 'desfazer' && !volta.current) { if (cs.length > 1) return responde('Não tenho mais como desfazer a anterior. Ajuste em Entregas.'); return responde('Não há nada para desfazer agora.'); }
    const mudo = cs.find(x => (x.acao === 'avisar' || x.acao === 'ligar') && !de(x).some(d => x.acao === 'ligar' ? d.phone : temZap(d)));
    if (mudo && cs.length === 1) return responde('Esta entrega não tem telefone. Pode me dizer: “o telefone é 67 9…”.');
    const ok = cs.filter(x => x !== mudo); lembra(ok, false); mostra(ok); setMsg(mudo ? 'Uma das entregas não tem telefone. Essa mensagem ficou de fora.' : '');
    diz(ok.length > 1 || ['gasto', 'corrigir', 'nova', 'desfazer'].includes(c.acao) ? 'dica' : c.acao === 'naodeu' ? (c.depois === 'amanha' ? 'amanha' : c.depois === 'devolver' ? 'devolver' : 'dica') : c.acao === 'refazer' ? 'ordem' : c.acao === 'waze' || c.acao === 'ligar' ? 'abrir' : c.acao === 'entregue' || c.acao === 'avisar' || c.acao === 'ordem' ? c.acao : 'dica');
  };
  const nao = () => { limpa(); espera.current = []; antes.current = null; setFase('pronto'); diz('cancela'); };
  /** Como um pedido aparece no cartão. */
  const ver = (c: Cmd) => {
    const ds = de(c), d = ds[0], zap = c.acao === 'avisar' ? ds.find(temZap) : undefined, onde = d && c.acao !== 'ordem' ? addrLine(d) + (ds.length > 1 ? ` · ${unitsOf(ds)} pacotes` : '') : '';
    const titulo = c.acao === 'entregue' ? 'Marcar como entregue' : c.acao === 'naodeu' ? (c.depois === 'amanha' ? 'Deixar para amanhã' : c.depois === 'devolver' ? 'Separar para devolver à base' : 'Marcar como não entregue') : c.acao === 'dica' ? 'Guardar esta dica' : c.acao === 'avisar' ? 'Abrir o WhatsApp com esta mensagem' : c.acao === 'ordem' ? `${c.nome} ${c.lugar === 'fim' ? 'por último' : 'primeiro'}` : c.acao === 'refazer' ? 'Refazer a ordem da rota' : c.acao === 'waze' ? 'Abrir no Waze' : c.acao === 'ligar' ? 'Ligar para o cliente' : c.acao === 'gasto' ? `Lançar ${brl(c.valor)}` : c.acao === 'corrigir' ? `Trocar ${NOME[c.campo].toLowerCase()}` : c.acao === 'nova' ? 'Juntar entrega nova' : c.acao === 'desfazer' ? 'Desfazer a anterior' : c.acao === 'fechar' ? 'Fechar o dia' : c.acao === 'abrir' ? 'Abrir a tela' : '';
    const igual = c.acao === 'nova' && ref.current.some(x => x.street.toLowerCase() === c.rua.toLowerCase() && x.number === c.numero);
    const extra = c.acao === 'entregue' ? (c.recebeu ? `Recebeu: ${c.recebeu}` : '') : c.acao === 'naodeu' ? c.motivo : c.acao === 'dica' ? `“${c.texto}”` : zap && c.acao === 'avisar' ? textoAviso(zap, c.tipo, c.min) : c.acao === 'ordem' ? `${ds.length} ${ds.length === 1 ? 'entrega muda' : 'entregas mudam'} de lugar. As outras continuam como estão.` : c.acao === 'refazer' ? 'O app recalcula o que falta. A ordem atual é trocada.'
      : c.acao === 'gasto' ? [GASTO[c.cat], c.litros ? `${num(c.litros)} litros` : '', c.nota, c.ontem ? 'ontem' : 'hoje'].filter(Boolean).join(' · ') : c.acao === 'corrigir' && d ? `${c.campo === 'telefone' ? (d.phone ? fmtPhone(d.phone) : 'sem telefone') : d[CAMPO[c.campo]] || 'vazio'} → ${c.campo === 'telefone' ? fmtPhone(c.valor) : c.valor}`
        : c.acao === 'nova' ? [[c.rua, c.numero || 'sem número'].join(', '), c.complemento, c.bairro, c.cliente, c.telefone && fmtPhone(c.telefone), c.pacotes > 1 ? `${c.pacotes} pacotes` : '', c.amanha ? 'para amanhã' : 'para hoje'].filter(Boolean).join(' · ') + (igual ? '. Atenção: já tem uma nesse endereço.' : '') : '';
    const link = c.acao === 'waze' && d?.lat != null ? navLinks({ lat: d.lat, lng: d.lng! }, undefined, d).waze : c.acao === 'ligar' ? telLink(ds.find(x => x.phone)?.phone || '') : zap ? `${waLink(zap.phone)}?text=${encodeURIComponent(extra)}` : '';
    return { titulo, onde, cliente: c.acao === 'ordem' ? '' : d?.customer || '', extra, link, zap };
  };
  /** Faz um pedido. Lê do celular na hora: pode ter mudado enquanto ela pensava. */
  const faz = async (c: Cmd, semLugar: boolean): Promise<{ feito: string; volta?: () => Promise<void> }> => {
    if (c.acao === 'desfazer') { const v = volta.current; volta.current = null; if (!v) throw new Error('nada'); await v(); return { feito: 'Desfeito' }; }
    if (c.acao === 'gasto') { const e = await save<Expense>({ kind: 'expense', cat: c.cat, amount: c.valor, liters: c.litros, note: c.nota || '', date: c.ontem ? addDays(today(), -1) : today(), by: getSession()?.name || '' } as any); return { feito: `${brl(c.valor)} lançado`, volta: () => remove(e.id) }; }
    if (c.acao === 'nova') { const e = await save<Delivery>({ kind: 'delivery', date: c.amanha ? tomorrow() : today(), status: 'pendente', customer: c.cliente, phone: c.telefone, street: c.rua, number: c.numero, complement: c.complemento, district: c.bairro, city: 'Três Lagoas', cep: '', product: '', tracking: '', packages: c.pacotes, notes: '' } as any); return { feito: 'Entrega nova juntada', volta: () => remove(e.id) }; }
    if (!('ids' in c)) return { feito: '' };
    const vivas = (await db.recs.bulkGet(c.ids)).filter(x => x && !x.deleted) as Delivery[], ok = c.acao === 'dica' || c.acao === 'corrigir' ? vivas : vivas.filter(x => x.status === 'pendente'); if (!ok.length) throw new Error('mudou');
    if (c.acao === 'entregue') { const v = await marcaEntregue(ok, c.recebeu, semLugar); if (!v) throw new Error('conta'); return { feito: 'Entregue ✓', volta: v }; }
    if (c.acao === 'naodeu') return { volta: await marcaNaoDeu(ok, c.motivo, c.depois), feito: c.depois === 'amanha' ? 'Ficou para amanhã' : c.depois === 'devolver' ? 'Separada para devolver' : 'Marcada como não entregue' };
    if (c.acao === 'dica') { await patchMany(ok.map(x => ({ id: x.id, changes: { dica: [x.dica, c.texto].filter(Boolean).join(', ').slice(0, 120) } }))); return { feito: 'Dica guardada', volta: () => patchMany(ok.map(x => ({ id: x.id, changes: { dica: x.dica } }))) }; }
    if (c.acao === 'corrigir') {
      const k = CAMPO[c.campo], lugar = ['numero', 'rua', 'bairro'].includes(c.campo);
      await patchMany(ok.map(x => ({ id: x.id, changes: { [k]: c.valor, ...(lugar ? { lat: undefined, lng: undefined, geo: undefined } : {}) } })));
      if (lugar) { procuraDeNovo(ok.map(x => x.id)); setTimeout(() => void geocodeMissing(() => dados.current.deliveries).catch(() => {}), 600); }
      return { feito: `${NOME[c.campo]} trocado`, volta: () => patchMany(ok.map(x => ({ id: x.id, changes: { [k]: x[k], ...(lugar ? { lat: x.lat, lng: x.lng, geo: x.geo } : {}) } }))) };
    }
    if (c.acao === 'ordem') {
      const li = (await all<Delivery>('delivery')).filter(x => x.date === today() && x.status === 'pendente').sort((a, b) => (a.trip ?? 99) - (b.trip ?? 99) || (a.seq ?? 999) - (b.seq ?? 999)), nova = reordena(li, ok.map(x => x.id), c.lugar); setManual(today(), true); liveWhy('ela pediu ao B2-Bot para mudar a ordem');
      await patchMany(nova.map((x, i) => ({ id: x.id, antes: x, changes: { seq: i, trip: li[i].trip ?? 1 } })).filter(x => x.antes.seq !== x.changes.seq || x.antes.trip !== x.changes.trip));
      return { feito: 'Ordem mudada', volta: () => patchMany(li.map(a => ({ id: a.id, changes: { seq: a.seq, trip: a.trip } }))) };
    }
    return { feito: '' };
  };
  const ocupado = useRef(false);
  const sim = async (cs = cmds, seguinte: Cmd[] = []) => {
    if (!cs.length || ocupado.current) return; ocupado.current = true; setBusy(true);
    const aqui = cs.filter(c => !FORA.includes(c.acao) && !TELA.includes(c.acao)), fora = cs.filter(c => FORA.includes(c.acao)), tela = cs.find(c => TELA.includes(c.acao)), ganho = aqui.flatMap(c => c.acao === 'entregue' ? de(c) : []).reduce((s, x) => s + payFor(x, dados.current), 0);
    const voltas: (() => Promise<void>)[] = [], feitos: string[] = [], feitas: Cmd[] = []; let falhou = '';
    // com várias casas de uma vez, o lugar onde ela está não é a porta de todas
    const semLugar = aqui.filter(c => c.acao === 'entregue').length > 1;
    for (const c of aqui) { try { const r = await faz(c, semLugar); feitos.push(r.feito); feitas.push(c); if (r.volta) voltas.unshift(r.volta); } catch (e: any) { falhou = e?.message === 'mudou' ? 'Essa entrega já não está pendente.' : e?.message === 'conta' ? 'A conta mudou. Nada foi marcado.' : 'Não consegui fazer agora. Tente pelo botão da tela.'; break; } }
    ocupado.current = false; setBusy(false);
    if (voltas.length) { const v: () => Promise<void> = async () => { if (volta.current === v) volta.current = null; for (const f of voltas) await f(); }; volta.current = v; toast(feitos.length > 1 ? `${feitos.length} coisas feitas` : feitos[0], 'ok', { label: 'Desfazer', run: () => { antes.current = null; void v(); } }); }
    else if (feitos.length) toast(feitos[0], 'ok');
    if (feitas.length) lembra(feitas, true);
    if (falhou) { espera.current = []; setCmds([]); return responde(feitos.length ? `Fiz só ${feitos.length} de ${aqui.length}. ${falhou}` : falhou); }
    if (ganho) celebrate(ganho);
    // WhatsApp, ligação e Waze saem do app: um toque para cada um, depois do resto
    if (fora.length && aqui.length) { lembra([...feitas, ...fora], true); mostra(tela ? [...fora, tela] : fora); return diz('abrir'); }
    if (fora.length) { const c = fora[0], z = ver(c).zap; if (c.acao === 'avisar' && z && c.tipo !== 'ausente') void patch<Delivery>(z.id, { avisadoEm: new Date().toISOString() }); lembra(cs, true); if (seguinte.length) return mostra(seguinte); return fecha(); }
    if (perguntas.current.length) { const q = perguntas.current; perguntas.current = []; espera.current = []; setTimeout(() => responde(q.map(informa).join(' '), 'numeros'), 350); return; }
    fecha(); if (feitos.length) diz(aqui.some(c => c.acao === 'entregue') ? 'feito2' : 'feito');
    if (tela?.acao === 'refazer') { try { sessionStorage.setItem('b2-pede-opt', '1'); } catch { /* */ } go('rotas'); window.dispatchEvent(new Event('b2-refazer')); } else if (tela?.acao === 'fechar') go('inicio/fechar'); else if (tela?.acao === 'abrir') go(TELAS[tela.tela]);
  };
  const tira = (i: number) => { const r = cmds.filter((_, k) => k !== i); if (!r.length) return nao(); mostra(r); lembra(r, false); };
  const um = cmds.length === 1 ? ver(cmds[0]) : null, soFora = cmds.length > 0 && FORA.includes(cmds[0].acao), link = soFora ? ver(cmds[0]).link : '';
  const ouvindo = fase === 'ouvindo' || fase === 'gravando';
  return (
    <Sheet open={open} onClose={fecha} title="Fale com o B2-Bot">
      <div className="ajd">
        {fase === 'pensando' ? <Etapas passos={['Ouvi você', msg, 'Te mostro antes de fazer']} n={1} fila={fila} lento={9} lentoTxt="Este pedido é mais complicado. Mais um instante." />
          : fase === 'confirma' && cmds.length ? <div className="ajd-c">
            {um ? <><h3>{um.titulo}?</h3>{um.onde && <b>{um.onde}</b>}{um.cliente && <span className="muted">{um.cliente}</span>}{um.extra && <p>{um.extra}</p>}</>
              : <><h3>{soFora ? 'Agora, um de cada vez' : `São estas ${cmds.length} coisas?`}</h3><ol>{cmds.map((c, i) => { const v = ver(c); return <li key={i}><span><Icon name={ICONE[c.acao] || 'check'} size={17} /></span><div><b>{v.titulo}</b>{v.onde && <small>{v.onde}</small>}{v.extra && <small>{v.extra}</small>}</div><button aria-label={`Tirar: ${v.titulo}`} disabled={busy} onClick={() => tira(i)}><Icon name="x" size={16} /></button></li>; })}</ol></>}
            {msg && <small className="muted">{msg}</small>}
            <div className="row"><button className="btn line lg" disabled={busy} onClick={nao}>Não</button>{link ? <a className="btn lime lg grow" href={link} target={cmds[0].acao === 'ligar' ? undefined : '_blank'} rel="noreferrer" onClick={() => void sim([cmds[0]], cmds.slice(1))}><Icon name="check" size={20} /> {cmds.length > 1 ? 'Abrir o primeiro' : 'Sim'}</a> : <button className="btn lime lg grow" disabled={busy || soFora} onClick={() => void sim()}><Icon name="check" size={20} /> {busy ? 'Fazendo…' : cmds.length > 1 ? 'Sim, tudo' : 'Sim'}</button>}</div></div>
            : <><div className="ajd-b"><Bot live act={ouvindo ? 'pensa' : fase === 'resposta' ? 'fala' : 'aceno'} /></div>
              <p className={'ajd-t' + (fase === 'resposta' ? ' r' : '')} aria-live="polite">{ouvindo ? vivo || (fase === 'gravando' ? 'Gravando. Toque de novo quando terminar.' : 'Pode falar…') : fase === 'resposta' ? msg : 'Fale do seu jeito. Pode pedir várias coisas de uma vez.'}</p></>}
        {fase !== 'pensando' && <button className={'ajd-mic' + (ouvindo ? ' on' : '')} aria-label={ouvindo ? 'Terminei de falar' : 'Falar'} onClick={() => ouvindo ? escuta.current?.para() : ouvir()}><Icon name={ouvindo ? 'check' : 'mic'} size={fase === 'confirma' ? 22 : 32} /></button>}
        {(fase === 'pronto' || fase === 'resposta') && <div className="v3-chips">{EXEMPLOS.map(x => <button key={x} onClick={() => { limpa(); setVivo(x); void pede(x); }}>{x}</button>)}</div>}
        {!ouvindo && fase !== 'pensando' && <form className="row" style={{ width: '100%' }} onSubmit={e => { e.preventDefault(); const t = q.trim(); if (!t) return; limpa(); setQ(''); setVivo(t); void pede(t); }}><input className="input grow" value={q} onChange={e => setQ(e.target.value)} placeholder="Ou escreva aqui…" aria-label="Escrever o pedido" /><button className="btn purple" aria-label="Enviar" disabled={!q.trim()}><Icon name="send" size={18} /></button></form>}
        {vozes().length > 0 && <button className="btn ghost sm" onClick={trocaVoz}><Icon name={voz ? 'volume' : 'mute'} size={16} /> {voz ? 'Voz ligada' : 'Voz desligada'}</button>}
      </div>
    </Sheet>
  );
}
