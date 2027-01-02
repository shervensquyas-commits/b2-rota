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
  | { acao: 'gasto'; cat: Cat; valor: number; litros?: number; nota?: string; ontem?: boolean }
  | { acao: 'corrigir'; ids: string[]; campo: Campo; valor: string }
  | { acao: 'nova'; rua: string; numero: string; bairro: string; complemento: string; cliente: string; telefone: string; pacotes: number; amanha?: boolean }
  | { acao: 'resumo'; periodo: Periodo; foco: 'ganho' | 'gasto' | 'entregas'; cat?: Cat }
  | { acao: 'recebi'; valor: number }
  | { acao: 'faltam' | 'desfazer' | 'refazer' | 'fechar' }
  | { acao: 'abrir'; tela: Tela };
export type Cat = 'combustivel' | 'manutencao' | 'estacionamento' | 'alimentacao' | 'perda' | 'outros';
export type Campo = 'numero' | 'telefone' | 'complemento' | 'rua' | 'bairro' | 'cliente';
export type Periodo = 'hoje' | 'ontem' | 'semana' | 'mes';
const CATS: Cat[] = ['combustivel', 'manutencao', 'estacionamento', 'alimentacao', 'perda', 'outros'], CAMPOS: Campo[] = ['numero', 'telefone', 'complemento', 'rua', 'bairro', 'cliente'], PERIODOS: Periodo[] = ['hoje', 'ontem', 'semana', 'mes'];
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

const catDe = (t: string): Cat | null => /gasolina|etanol|\balcool|combustivel|abastec|tanque|diesel/.test(t) ? 'combustivel' : /almoc|lanche|comida|marmita|\bagua|\bcafe\b|refri|salgado|jantar/.test(t) ? 'alimentacao' : /estaciona|zona azul/.test(t) ? 'estacionamento' : /\boleo\b|pneu|oficina|mecanic|borrach|lavagem|lavar o carro|revisao/.test(t) ? 'manutencao' : null;
const num = (s: string) => Number(s.replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
const periodoDe = (t: string): Periodo => /\bontem\b/.test(t) ? 'ontem' : /\bsemana\b/.test(t) ? 'semana' : /\bmes\b/.test(t) ? 'mes' : 'hoje';
const TIPOS: [string, RegExp][] = [['dica', /\b(anota|anote|dica|lembra que|guarda que)\b/], ['avisar', /\b(avisa|avise)\b|\bmanda (um |uma )?(mensagem|zap|whats)/], ['gasto', /\b(gastei|paguei|abasteci|coloquei .*(reais|gasolina)|botei .*(reais|gasolina))\b/], ['ordem', /\b(por|pro|para o) (ultimo|final|fim)\b|\bprimeiro\b/], ['corrigir', /\b(numero|telefone|endereco) (certo|correto)\b|\bcorrige\b/], ['abrir', /\bwaze\b|\b(liga|ligar) (pro|para|pra)\b/], ['naodeu', /\bninguem\b|\bausente\b|\brecus|\bfechad|\bnao (entreguei|deu|consegui|atend|tinha)/], ['entregue', /\b(entreguei|deixei com|deixei na|deixei no|ja foi entregue)\b/]];
/** Mais de um pedido na mesma frase? Aí quem separa é a IA: o celular não arrisca fazer só metade. */
export function varios(texto: string, l: PStop[] = []): boolean {
  const t = limpo(texto), tipos = new Set(t.split(/[,.;]|\s(?:e|depois|entao|tambem)\s/).map(p => TIPOS.find(([, r]) => r.test(p))?.[0]).filter(Boolean));
  if (tipos.size > 1) return true; if (tipos.has('dica') || tipos.has('avisar')) return false;
  if (tipos.size && /\b(tambem|as duas|os dois|as tres|os tres|todas|todos|essa e a|a outra|a seguinte)\b|\be (a|o) (proxim|d[ao] )/.test(t)) return true;
  const ns = new Set(t.match(/\b\d{1,5}\b/g) || []); return tipos.size > 0 && new Set(l.filter(s => ns.has(limpo(s.number))).map(s => limpo(s.number))).size > 1;
}
/** Frase que só faz sentido com o que foi dito antes: "não, era o 30", "a outra". */
export const continua = (texto: string) => { const t = limpo(texto).trim(); return /^(nao|opa|ops|errei|desculpa|na verdade|era|quer dizer|perai|essa nao)\b.{0,12}\b(era|outra|outro|errei|verdade|quer dizer)\b/.test(t) || /^(era|e) (o|a|no|na|do|da)\b/.test(t) || /^(a|o|na|no|da|do) (outr[oa]|de cima|de baixo|anterior)\b/.test(t) || /\b(a mesma coisa|o mesmo|essa mesma|de novo nao)\b/.test(t); };
/** "não, era o 30": o mesmo pedido de antes, na casa certa. Só quando ela diz qual é; senão devolve null e a IA tenta. */
export function corrige(texto: string, antes: Cmd[], feito: boolean, l: PStop[]): Cmd[] | null {
  const c = antes.filter(x => x.acao !== 'desfazer'); if (c.length !== 1 || !('ids' in c[0]) || !['entregue', 'naodeu', 'dica', 'avisar'].includes(c[0].acao) || !continua(texto)) return null;
  const t = limpo(texto), velhas = c[0].ids, outras = l.filter(s => !velhas.includes(s.id)); if (nega(t)) return null;
  const n: string[] = t.match(/\b\d{1,5}\b/g) || [], disse = outras.filter(s => n.includes(limpo(s.number)) || palavras(s.street).some(w => t.split(/[^a-z0-9]+/).includes(w))); if (!disse.length) return null;
  const a = alvo(texto, outras); if ('erro' in a) return null;
  const novo = { ...c[0], ids: a.ids } as Cmd; if (novo.acao === 'entregue') delete novo.recebeu;
  return feito ? [{ acao: 'desfazer' }, novo] : [novo];
}
/** A frase fala em corrigir ou voltar atrás? Sem isso, a IA não pode desfazer nada. */
export const querDesfazer = (texto: string) => /\b(desfa[zcs]|volta|cancela|errei|errad[oa]|engan|na verdade|quer dizer|nao era|era (o|a|no|na|do|da)|opa|ops|nao foi)/.test(limpo(texto));
export const ehSim = (t: string) => /^(sim|isso|isso mesmo|isso ai|pode|pode sim|pode fazer|pode marcar|confirma|confirmo|confirmar|certo|ta certo|beleza|manda|manda ver|ok|faz isso|claro|com certeza|e isso)( por favor)?[.!]?$/.test(limpo(t).trim());
export const ehNao = (t: string) => /^(nao|nao nao|cancela|cancelar|deixa|deixa pra la|esquece|para|errado)[.!]?$/.test(limpo(t).trim());

export function entende(texto: string, l: PStop[]): Leitura {
  if (varios(texto, l) || continua(texto)) return null;
  const o = texto.normalize('NFC').trim(), t = limpo(o); if (t.length < 2) return null;
  const com = (f: (ids: string[]) => Cmd): Leitura => { const a = alvo(o, l); return 'erro' in a ? a : { cmd: f(a.ids) }; };
  // dúvidas sobre o app vão para a conversa
  if (/^(como|por que|porque|o que e|para que|pra que|qual a diferenca|vale a pena)\b/.test(t)) return null;
  if (/^(desfaz|desfazer|desfaca|volta atras|cancela (isso|o ultimo|a ultima))\b/.test(t)) return { cmd: { acao: 'desfazer' } };
  if (/\bquant[oa]s?\b/.test(t) && !/\bfalt/.test(t)) {
    const periodo = periodoDe(t), cat = catDe(t) || undefined;
    if (/\b(gast|paguei|foi de)/.test(t) || cat) return { cmd: { acao: 'resumo', periodo, foco: 'gasto', cat } };
    if (/\b(entreguei|entregamos|fizemos entrega|fiz entrega|entregas (eu )?(fiz|fizemos))/.test(t)) return { cmd: { acao: 'resumo', periodo, foco: 'entregas' } };
    if (/\b(ganh|fiz|fizemos|lucr|deu hoje|rendeu|tirei|tiramos)/.test(t)) return { cmd: { acao: 'resumo', periodo, foco: 'ganho' } };
  }
  const caiu = /\b(recebi|recebemos|caiu|pagaram|depositaram)\b.*?(?:r\$\s*)?(\d[\d.]*(?:,\d{1,2})?)\s*(?:reais|real|conto)?(?: na conta)?/.exec(t); if (caiu && /reais|real\b|r\$|conto|pagamento|na conta/.test(t) && num(caiu[2]) > 0) return { cmd: { acao: 'recebi', valor: num(caiu[2]) } };
  if (/\bconfer(e|ir|i)\b.*\bpagamento\b/.test(t)) return { cmd: { acao: 'recebi', valor: 0 } };
  // gasto: precisa de um valor e de dinheiro na frase
  const cat = catDe(t), pagou = /\b(gastei|paguei|abasteci|coloquei|botei|pus|lanca|lancar|gasto de|despesa)\b/.test(t);
  if (pagou && (cat || /reais|r\$|conto/.test(t))) {
    const lit = /(\d+(?:[.,]\d+)?)\s*(?:litros?|l)\b/.exec(t), val = /r\$\s*(\d[\d.]*(?:,\d{1,2})?)/.exec(t) || /(\d[\d.]*(?:,\d{1,2})?)\s*(?:reais|real|conto|pila)/.exec(t) || (lit ? null : /(\d[\d.]*(?:,\d{1,2})?)/.exec(t)), cent = /reais e (\d{1,2})(?: centavos)?\b/.exec(t), v = val ? num(val[1]) + (cent && !lit ? +cent[1] / 100 : 0) : 0;
    if (!val) return /\d/.test(t) ? null : { erro: 'Quanto foi? Diga, por exemplo: “coloquei 50 reais de gasolina”.' };
    return v > 0 && v <= 5000 ? { cmd: { acao: 'gasto', cat: cat || 'outros', valor: v, ...(lit && cat === 'combustivel' ? { litros: num(lit[1]) } : {}), ...(/\bontem\b/.test(t) ? { ontem: true } : {}) } } : { erro: 'Esse valor ficou estranho. Pode repetir?' };
  }
  const tel = /\b(telefone|celular|whats(app)?|zap)\b/.test(t) && /(\d[\d\s().-]{7,}\d)/.exec(t); if (tel) { const v = tel[1].replace(/\D/g, ''); if (v.length >= 8 && v.length <= 13) { const a = alvo(o.replace(tel[1], ' '), l); return 'erro' in a ? a : { cmd: { acao: 'corrigir', ids: a.ids, campo: 'telefone', valor: v } }; } }
  const nn = /\b(?:numero (?:certo|correto)(?: da casa)?(?: aqui)?(?: e| eh)?|(?:corrige|muda|troca) o numero(?: da casa)?(?: para| pra| pro)?)\s*:?\s*(\d{1,5}[a-z]?)$/.exec(t.replace(/[.!]$/, '')); if (nn) return l.length ? { cmd: { acao: 'corrigir', ids: mesma(l, l[0]), campo: 'numero', valor: nn[1].toUpperCase() } } : { erro: 'Não há entregas pendentes hoje.' };
  if (/\bquant[oa]s?\b.*\b(falt|entreg|pacote|tem hoje)|\bfalta(m)? quant/.test(t)) return { cmd: { acao: 'faltam' } };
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
    case 'gasto': { const v = Number(j.valor), li = Number(j.litros), cat = CATS.includes(j.categoria) ? j.categoria as Cat : 'outros'; return v > 0 && v <= 5000 ? { acao: 'gasto', cat, valor: Math.round(v * 100) / 100, ...(cat === 'combustivel' && li > 0 && li < 200 ? { litros: li } : {}), ...(txt(j.nota, 60) ? { nota: txt(j.nota, 60) } : {}), ...(j.dia === 'ontem' ? { ontem: true } : {}) } : null; }
    case 'corrigir': { const v = txt(String(j.valor ?? ''), 80), campo = j.campo as Campo, fone = v.replace(/\D/g, ''); if (!uma.length || !v || !CAMPOS.includes(campo)) return null; if (campo === 'telefone') return fone.length >= 8 && fone.length <= 13 ? { acao: 'corrigir', ids: uma, campo, valor: fone } : null; return campo === 'numero' && v.length > 8 ? null : { acao: 'corrigir', ids: uma, campo, valor: v }; }
    case 'nova': { const rua = txt(j.rua, 80); return rua.length > 2 ? { acao: 'nova', rua, numero: txt(String(j.numero ?? ''), 8), bairro: txt(j.bairro, 40), complemento: txt(j.complemento, 60), cliente: txt(j.cliente, 60), telefone: txt(String(j.telefone ?? ''), 20).replace(/\D/g, ''), pacotes: Number(j.pacotes) > 1 && Number(j.pacotes) <= 50 ? Math.round(Number(j.pacotes)) : 1, ...(j.dia === 'amanha' ? { amanha: true } : {}) } : null; }
    case 'resumo': case 'ganho': return { acao: 'resumo', periodo: PERIODOS.includes(j.periodo) ? j.periodo : 'hoje', foco: ['gasto', 'entregas'].includes(j.foco) ? j.foco : 'ganho', ...(CATS.includes(j.categoria) ? { cat: j.categoria } : {}) };
    case 'faltam': case 'desfazer': case 'refazer': case 'fechar': return { acao: j.acao };
    case 'abrir': return j.tela in TELAS ? { acao: 'abrir', tela: j.tela } : null;
    default: return null;
  }
}
/** Vários pedidos numa resposta. Se um deles não servir, ou se dois se contradisserem na mesma casa, não faz nenhum: pergunta. */
export function validaPedidos(j: any, l: PStop[]): { cmds: Cmd[] } | { erro: string } | null {
  const bruto: any[] = (Array.isArray(j?.pedidos) ? j.pedidos : j?.acao ? [j] : []).slice(0, 12); if (!bruto.length || bruto.every(p => p?.acao === 'conversa')) return null;
  const cmds: Cmd[] = [];
  for (const p of bruto) {
    // marcar várias casas: um pedido por casa, para aparecerem todas na confirmação
    const casas = ['entregue', 'naodeu', 'dica'].includes(p?.acao) && Array.isArray(p.paradas) && p.paradas.length > 1 ? p.paradas.map((n: any) => ({ ...p, paradas: [n] })) : [p];
    for (const x of casas) { const c = validaIA(x, l); if (!c && bruto.length === 1) return null; if (!c) return { erro: 'Entendi só uma parte. Pode dizer de novo, uma coisa de cada vez?' }; if (!cmds.some(y => JSON.stringify(y) === JSON.stringify(c))) cmds.push(c); }
  }
  const visto = new Map<string, string>();
  for (const c of cmds) if (c.acao === 'entregue' || c.acao === 'naodeu') for (const id of c.ids) { if (visto.has(id)) return { erro: 'Fiquei na dúvida: essa casa foi entregue ou não?' }; visto.set(id, c.acao); }
  // desfazer vem sempre antes do resto
  return { cmds: cmds.sort((a, b) => +(b.acao === 'desfazer') - +(a.acao === 'desfazer')) };
}
/** Ordem nova: as escolhidas vão para o fim ou para o começo, sem baralhar as outras. */
export const reordena = <T extends { id: string }>(l: T[], ids: string[], lugar: 'fim' | 'inicio') => { const s = new Set(ids), a = l.filter(x => s.has(x.id)), b = l.filter(x => !s.has(x.id)); return lugar === 'fim' ? [...b, ...a] : [...a, ...b]; };
