// Entende pedidos falados ou escritos sem gastar IA. Regras puras: só dizem o que a pessoa quer; quem executa pede confirmação.
export interface PStop { id: string; street: string; number: string; district?: string; customer?: string; complement?: string; phone?: string }
export type Motivo = 'Cliente ausente' | 'Endereço não encontrado' | 'Recusou o pacote' | 'Local fechado' | 'Área de risco' | 'Pacote danificado' | 'Outro';
export const MOTIVOS: Motivo[] = ['Cliente ausente', 'Endereço não encontrado', 'Recusou o pacote', 'Local fechado', 'Área de risco', 'Pacote danificado', 'Outro'];
export const TELAS = { inicio: 'inicio', rotas: 'rotas', entregas: 'entregas', financeiro: 'financeiro', perfil: 'perfil', garagem: 'carro', historico: 'historico', lista: 'entregas/lista', etiqueta: 'entregas/nova/foto' } as const;
export type Tela = keyof typeof TELAS;
export type Cmd =
  | { acao: 'entregue'; ids: string[]; recebeu?: string }
  | { acao: 'naodeu'; ids: string[]; motivo: Motivo; depois: 'amanha' | 'devolver' | 'so' }
  | { acao: 'dica'; ids: string[]; texto: string }
  | { acao: 'avisar'; ids: string[]; tipo: 'caminho' | 'cheguei' | 'ausente' | 'atraso'; min?: number }
  | { acao: 'waze' | 'ligar' | 'proxima'; ids: string[] }
  | { acao: 'ordem'; ids: string[]; lugar: 'fim' | 'inicio'; nome: string }
  | { acao: 'faltam' | 'ganho' | 'refazer' | 'fechar' }
  | { acao: 'abrir'; tela: Tela };
export type Leitura = { cmd: Cmd } | { erro: string } | null;

/** Sem acento e minúsculo, letra a letra: as posições continuam iguais às do texto original. */
export const limpo = (s: string) => [...s.normalize('NFC')].map(c => (c.normalize('NFD')[0] || c).toLowerCase()).join('');
const GENERICO = new Set(['rua', 'avenida', 'travessa', 'viela', 'alameda', 'estrada', 'rodovia', 'praca', 'numero', 'casa', 'bairro', 'jardim', 'vila', 'parque', 'para', 'pela', 'pelo', 'com', 'dos', 'das', 'entrega', 'entregas', 'pacote', 'pacotes', 'cliente', 'proxima', 'proximo', 'ultimo', 'ultima', 'primeiro', 'primeira', 'amanha', 'hoje', 'coronel', 'doutor', 'professor', 'santa', 'santo', 'nossa', 'senhora']);
const palavras = (s?: string) => limpo(s || '').split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !GENERICO.has(w));
const casa = (a: PStop, b: PStop) => limpo(a.street) === limpo(b.street) && limpo(a.number) === limpo(b.number) && limpo(a.complement || '') === limpo(b.complement || '');
const mesma = (l: PStop[], a: PStop) => l.filter(x => casa(x, a)).map(x => x.id);

/** De qual parada ela fala? Sem dizer nada, é a próxima. */
export function alvo(texto: string, l: PStop[]): { ids: string[] } | { erro: string } {
  if (!l.length) return { erro: 'Não há entregas pendentes hoje.' };
  const t = limpo(texto).replace(/(\d)\.(\d{3})\b/g, '$1$2'), nums: string[] = t.match(/\b\d{1,5}\b/g) || [], fala = new Set(t.split(/[^a-z0-9]+/));
  const pontos = l.map(s => { const rua = palavras(s.street), cli = palavras((s.customer || '').split(' ')[0]), r = rua.filter(w => fala.has(w)).length, n = !!s.number && nums.includes(limpo(s.number)); return { s, v: (rua.length > 0 && r > 0 ? 2 * r / rua.length : 0) + (n ? 2 : 0) + (cli.length && fala.has(cli[0]) ? 1.5 : 0) }; });
  const max = Math.max(...pontos.map(p => p.v));
  if (max < 1) return /\b(rua|avenida|av|travessa|viela|alameda)\s+[a-z]{3,}/.test(t) ? { erro: 'Não achei esse endereço nas pendentes de hoje.' } : { ids: mesma(l, l[0]) };
  const bons = pontos.filter(p => p.v === max).map(p => p.s), g = mesma(l, bons[0]);
  return bons.every(b => g.includes(b.id)) ? { ids: g } : { erro: `Achei mais de uma: ${bons.slice(0, 3).map(b => `${b.street}, ${b.number}`).join('; ')}. Diga o número da casa.` };
}
/** Todas de um bairro ou de uma rua. */
export function grupo(texto: string, l: PStop[]): { ids: string[]; nome: string } | null {
  const t = ' ' + limpo(texto).replace(/[^a-z0-9]+/g, ' ') + ' ', dist = [...new Set(l.map(s => s.district?.trim()).filter(Boolean) as string[])].filter(b => t.includes(' ' + limpo(b).replace(/[^a-z0-9]+/g, ' ').trim() + ' ') || (palavras(b).length > 0 && palavras(b).every(w => t.includes(' ' + w + ' ')))).sort((a, b) => b.length - a.length)[0];
  if (dist) return { nome: dist, ids: l.filter(s => limpo(s.district || '') === limpo(dist)).map(s => s.id) };
  const rua = [...new Set(l.map(x => x.street))].filter(r => palavras(r).length > 0 && palavras(r).every(w => t.includes(' ' + w + ' '))).sort((a, b) => b.length - a.length)[0], n = t.match(/\b\d{1,5}\b/)?.[0];
  if (rua && !n) { const d = l.filter(x => limpo(x.street) === limpo(rua)); return { nome: rua, ids: d.map(x => x.id) }; }
  if (!n && !rua) return null;
  const a = alvo(texto, l); if ('erro' in a) return null; const s = l.find(x => x.id === a.ids[0])!; return { nome: `${s.street}, ${s.number}`, ids: a.ids };
}
const maius = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
function quemRecebeu(o: string, t: string) {
  const m = /(?:quem recebeu foi|recebeu foi|recebeu|recebido por|recebida por|deixei com|deixei no|deixei na|entreguei (?:para|pra|pro|ao|com|na mao d[aeo]))\s+(?:(?:o|a|os|as|um|uma|foi|minha|meu)\s+)*/.exec(t); if (!m) return undefined;
  const i = m.index + m[0].length, r = t.slice(i), f = /[,.;!?]|\s(?:e|na rua|no numero|numero|da rua|na avenida|agora|hoje|aqui|ai)\b/.exec(r), s = o.slice(i, f ? i + f.index : undefined).trim().slice(0, 40);
  return s.length >= 2 && !/^\d/.test(s) ? maius(s) : undefined;
}
const nega = (t: string): Motivo | null => /nao (achei|encontrei|existe|acho)|endereco (errado|nao)|numero nao existe/.test(t) ? 'Endereço não encontrado' : /recus|nao quis|nao aceit/.test(t) ? 'Recusou o pacote' : /danific|rasgad|amassad|quebrad|molhad/.test(t) ? 'Pacote danificado' : /perig|area de risco/.test(t) ? 'Área de risco'
  : /ninguem|ausente|nao (atende|tinha|estava|tava|esta em casa|tem gente)|casa vazia/.test(t) ? 'Cliente ausente' : /fechad/.test(t) ? 'Local fechado' : /nao (entreguei|deu|consegui|foi entregue)/.test(t) ? 'Outro' : null;

export function entende(texto: string, l: PStop[]): Leitura {
  const o = texto.normalize('NFC').trim(), t = limpo(o); if (t.length < 2) return null;
  const com = (f: (ids: string[]) => Cmd): Leitura => { const a = alvo(o, l); return 'erro' in a ? a : { cmd: f(a.ids) }; };
  // dúvidas sobre o app vão para a conversa
  if (/^(como|por que|porque|o que e|para que|pra que|qual a diferenca|vale a pena)\b/.test(t)) return null;
  if (/\bquant[oa]s?\b.*\b(falt|entreg|pacote|tem hoje)|\bfalta(m)? quant/.test(t)) return { cmd: { acao: 'faltam' } };
  if (/\bquanto\b.*\b(ganh|fiz|fizemos|lucr|deu hoje)/.test(t)) return { cmd: { acao: 'ganho' } };
  if (/\b(anota|anote|anotar|dica|lembra que|lembre que|guarda que)\b/.test(t)) { const m = /\b(?:anota|anote|anotar|dica|lembra|lembre|guarda)\b(?:\s+(?:ai|aqui|que|uma|dica|nesta|nessa|desta|dessa|casa|para|a|proxima|vez))*[:,\s]*/.exec(t)!, txt = maius(o.slice(m.index + m[0].length).trim()).slice(0, 120); if (txt.length < 3) return { erro: 'O que eu anoto? Diga, por exemplo: “anota portão azul”.' }; return l.length ? { cmd: { acao: 'dica', ids: mesma(l, l[0]), texto: txt } } : { erro: 'Não há entregas pendentes hoje.' }; }
  if (/\b(avisa|avise|avisar|manda (um |uma )?(mensagem|zap|whats|recado)|fala (pro|para o|com o) cliente)/.test(t)) { const min = /(\d{1,3})\s*min/.exec(t), h = /meia hora/.test(t) ? 30 : /uma hora|1 hora/.test(t) ? 60 : 0; const tipo = /atras|demor/.test(t) ? 'atraso' : /ninguem|nao atende|ausente/.test(t) ? 'ausente' : /chegu|na frente|no portao|na porta/.test(t) ? 'cheguei' : 'caminho'; if (l.length) return { cmd: { acao: 'avisar', ids: min || h ? mesma(l, l[0]) : (x => 'ids' in x ? x.ids : mesma(l, l[0]))(alvo(o, l)), tipo, min: min ? +min[1] : h || undefined } }; return { erro: 'Não há entregas pendentes hoje.' }; }
  const fim = /(por|pro|para o|no|pra o)\s*(ultimo|final|fim)\b|\bultim[oa]s?\b/.test(t), ini = /\b(primeiro|primeira|em primeiro|antes de tudo|no comeco|agora primeiro)\b/.test(t);
  if ((fim || ini) && /\b(deixa|deixe|deixar|coloca|coloque|poe|ponha|bota|passa|joga|manda|faz|fazer|quero|comeca|comecar|vai|ir)\b/.test(t)) { const g = grupo(o, l); return g ? { cmd: { acao: 'ordem', lugar: fim ? 'fim' : 'inicio', ids: g.ids, nome: g.nome } } : { erro: 'Não achei esse bairro ou rua nas pendentes de hoje.' }; }
  const ruim = nega(t);
  if (ruim) return com(ids => ({ acao: 'naodeu', ids, motivo: ruim, depois: /devolv|base|transportadora/.test(t) || (ruim === 'Recusou o pacote' || ruim === 'Pacote danificado' || ruim === 'Área de risco') && !/amanha/.test(t) ? 'devolver' : 'amanha' }));
  if (/\b(entreguei|entregue|entregues|deixei|recebeu|recebido|ja foi entregue|marca(r)? (como )?entregue)\b/.test(t) && !/\?$/.test(o)) { const r = quemRecebeu(o, t); return com(ids => ({ acao: 'entregue', ids, ...(r ? { recebeu: r } : {}) })); }
  if (/\b(refaz|refazer|refaca|otimiza|otimizar|recalcula|recalcular)\b|monta a rota/.test(t)) return { cmd: { acao: 'refazer' } };
  if (/\b(fecha|fechar|encerra|encerrar|termina|terminar|acabar|acabou)\b.*\b(dia|expediente)\b/.test(t)) return { cmd: { acao: 'fechar' } };
  if (/\bwaze\b|\bme leva\b|\bnavega/.test(t)) return com(ids => ({ acao: 'waze', ids }));
  if (/\b(liga|ligar|telefona)\b.*\b(cliente|ele|ela|para|pra|pro)\b|^ligar?$/.test(t)) return com(ids => ({ acao: 'ligar', ids }));
  const tela = /\b(abre|abrir|mostra|mostrar|vai para|ir para|quero ver)\b/.test(t) && (Object.keys(TELAS) as Tela[]).find(k => t.includes(k === 'rotas' ? 'rota' : k === 'entregas' ? 'entregas' : k)); if (tela) return { cmd: { acao: 'abrir', tela } };
  if (/\b(proxima|proximo)\b|\bonde (eu )?vou\b|\bqual (o )?(numero|endereco)\b/.test(t)) return l.length ? { cmd: { acao: 'proxima', ids: mesma(l, l[0]) } } : { erro: 'Não há entregas pendentes hoje.' };
  return null;
}

/** A resposta da IA só passa se for uma das ações conhecidas, sobre paradas que existem. */
export function validaIA(j: any, l: PStop[]): Cmd | null {
  const ids = [...new Set((Array.isArray(j?.paradas) ? j.paradas : []).map((i: any) => l[Number(i) - 1]?.id).filter(Boolean))] as string[], txt = (v: any, n: number) => typeof v === 'string' ? v.trim().slice(0, n) : '', uma = ids.length ? mesma(l, l.find(s => s.id === ids[0])!) : [];
  switch (j?.acao) {
    case 'entregue': return uma.length ? { acao: 'entregue', ids: uma, ...(txt(j.recebeu, 40) ? { recebeu: txt(j.recebeu, 40) } : {}) } : null;
    case 'naodeu': return uma.length ? { acao: 'naodeu', ids: uma, motivo: MOTIVOS.includes(j.motivo) ? j.motivo : 'Outro', depois: ['amanha', 'devolver', 'so'].includes(j.depois) ? j.depois : 'amanha' } : null;
    case 'dica': return uma.length && txt(j.texto, 120).length > 2 ? { acao: 'dica', ids: uma, texto: txt(j.texto, 120) } : null;
    case 'avisar': return uma.length ? { acao: 'avisar', ids: uma, tipo: ['caminho', 'cheguei', 'ausente', 'atraso'].includes(j.tipo) ? j.tipo : 'caminho', min: Number(j.min) > 0 && Number(j.min) < 300 ? Math.round(Number(j.min)) : undefined } : null;
    case 'waze': case 'ligar': case 'proxima': return uma.length ? { acao: j.acao, ids: uma } : null;
    case 'ordem': return ids.length ? { acao: 'ordem', ids, lugar: j.lugar === 'inicio' ? 'inicio' : 'fim', nome: txt(j.nome, 50) || (ids.length === 1 ? l.find(s => s.id === ids[0])!.street : `${ids.length} entregas`) } : null;
    case 'faltam': case 'ganho': case 'refazer': case 'fechar': return { acao: j.acao };
    case 'abrir': return j.tela in TELAS ? { acao: 'abrir', tela: j.tela } : null;
    default: return null;
  }
}
/** Ordem nova: as escolhidas vão para o fim ou para o começo, sem baralhar as outras. */
export const reordena = <T extends { id: string }>(l: T[], ids: string[], lugar: 'fim' | 'inicio') => { const s = new Set(ids), a = l.filter(x => s.has(x.id)), b = l.filter(x => !s.has(x.id)); return lugar === 'fim' ? [...b, ...a] : [...a, ...b]; };
