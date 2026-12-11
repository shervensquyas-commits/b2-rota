// Base de conhecimento do assistente B2-Bot. Responde só sobre o app.
// Usada offline (busca por palavras) e online (vai como contexto para a IA).
export interface KB { q: string; tags: string; a: string; go?: string }

export const KB_ITEMS: KB[] = [
  { q: 'Como adiciono uma entrega?', tags: 'adicionar nova entrega cadastrar pacote', a: 'Toque em “+” (Entregas → Nova entrega). Pode fotografar a etiqueta para preencher sozinho, buscar a morada ou o CEP, ou escrever à mão. Guardou, já entra no mapa e na rota do dia.', go: 'entregas/nova' },
  { q: 'Como funciona a foto da etiqueta?', tags: 'foto etiqueta camera ler scanner ocr shopee tiktok total express amazon', a: 'Em Nova entrega toque em “Fotografar etiqueta”. Com internet, a IA lê nome, morada, CEP, telefone, produto e rastreio. Sem internet, o telemóvel lê o texto sozinho (mais devagar e menos certeiro). Confira sempre os campos antes de guardar.', go: 'entregas/nova' },
  { q: 'Como faço a rota mais curta?', tags: 'rota otimizar menor caminho ordem ordem das entregas mais perto', a: 'Abra Rotas e toque em “Otimizar rota”. O app calcula a ordem pelas ruas reais (com internet) ou por estimativa (sem internet), começando no ponto de partida definido em Perfil. Depois toque em “Iniciar rota”.', go: 'rotas' },
  { q: 'Como uso o mapa sem internet?', tags: 'offline sem internet mapa baixar download', a: 'Em Perfil → Mapa offline toque em “Baixar mapa de Três Lagoas” (uns poucos MB, faça no Wi-Fi). Depois disso o mapa abre sem internet. Otimize a rota do dia ainda com rede para ficar com as ruas certinhas.', go: 'perfil/mapa' },
  { q: 'Como abro no Waze ou Google Maps?', tags: 'waze google maps navegar gps direção', a: 'Durante a rota, no cartão da próxima entrega, toque em “Waze” ou “Maps”. O endereço abre direto no aplicativo.' },
  { q: 'Como ligo ou mando WhatsApp ao cliente?', tags: 'ligar telefone whatsapp cliente mensagem contato', a: 'No cartão da entrega toque em “Ligar” ou “WhatsApp”. O WhatsApp já vai com uma mensagem pronta a avisar que estão a chegar.' },
  { q: 'Como marco uma entrega como feita?', tags: 'entregue concluir marcar feita prova foto assinatura', a: 'Na rota, toque em “Entregue”. Pode tirar foto do pacote na porta ou pedir assinatura no ecrã como prova. Fica registado quem entregou e a hora.' },
  { q: 'E se o cliente não estiver?', tags: 'não entregue ausente reagendar falhou cliente ausente endereço errado', a: 'Toque em “Não entregue”, escolha o motivo (ausente, endereço não encontrado, recusou…) e, se quiser, reagende para outro dia. A entrega volta para a lista desse dia.' },
  { q: 'Como planejo o dia de amanhã?', tags: 'plano planejar amanhã quantas entregas lembrete agenda começar terminar', a: 'Em Plano, escreva quantas entregas vão pegar e a hora de saída. O app diz quanto tempo, km e combustível vai levar, quantas viagens, onde começar e terminar, e cria lembretes (véspera, checklist, saída, fim).', go: 'plano' },
  { q: 'Vale a pena pegar mais entregas?', tags: 'vale a pena compensa pegar mais 70 capacidade conselheiro', a: 'Em Plano → “Vale a pena?” escreva o número (ex.: 70). O app compara ganho, combustível, manutenção e tempo para o dia, semana e mês, e diz quantas cabem em 2h, 4h ou no dia inteiro.', go: 'plano' },
  { q: 'Como registo o km e as horas?', tags: 'km hodometro odometro quilometragem inicio fim jornada turno horas pausa', a: 'No Início toque em “Começar o dia” e escreva o km do painel. No fim, “Terminar o dia” e o km final. O app usa isto para o combustível real e as horas trabalhadas. Dá para pausar o almoço.', go: 'inicio' },
  { q: 'Como lanço abastecimento ou despesa?', tags: 'despesa gasto abastecimento combustivel gasolina etanol estacionamento alimentação lançar', a: 'Financeiro → “+ Despesa”. Escolha a categoria (combustível, manutenção, estacionamento, alimentação, perda/multa, outros) e o valor. No abastecimento ponha os litros para o app acertar o consumo.', go: 'financeiro/despesa' },
  { q: 'Como o lucro é calculado?', tags: 'lucro calculo ganho como calcula custo por km manutenção reserva', a: 'Lucro = ganhos das entregas − combustível (km ÷ km/L × preço) − reserva de manutenção (R$/km) − despesas extra − perdas. Gastos de manutenção saem primeiro da reserva; só o que passar dela pesa no lucro. As contas pagas saem depois, na “Sobra”.', go: 'financeiro' },
  { q: 'Como funcionam as metas?', tags: 'meta objetivo semanal mensal diario teto gastos limite', a: 'Em Perfil → Metas definem lucro e entregas por dia, semana e mês, e um teto de gastos. O Início e o Financeiro mostram o progresso e quantas entregas por dia faltam para chegar lá.', go: 'perfil/metas' },
  { q: 'Como divido o dinheiro entre nós duas?', tags: 'dividir divisao irmãs barbara beatriz metade parte cada uma', a: 'No Financeiro aparece a divisão: pelo número de entregas de cada uma ou meio a meio (escolha em Perfil → Ganhos). Cada entrega guarda quem a fez.', go: 'financeiro' },
  { q: 'Como tiro o relatório do mês?', tags: 'relatório mensal imposto ir mei contabilidade exportar csv pdf imprimir', a: 'Financeiro → “Relatório do mês”. Mostra ganhos, despesas por categoria, km e lucro, pronto para MEI/IR. Pode exportar CSV ou guardar em PDF pela impressão do navegador.', go: 'relatorio' },
  { q: 'Como marco um dano no carro?', tags: 'carro dano pneu furado arranhão amassado 3d modelo manutenção', a: 'Em Carro, gire o modelo 3D com o dedo e toque no ponto do dano. Escolha o tipo (pneu, arranhão, amassado…), o custo e guarde. Quando resolver, marque como resolvido e o custo entra nas despesas.', go: 'carro' },
  { q: 'Como faço o checklist do carro?', tags: 'checklist carro pneus óleo luzes documentos antes de sair', a: 'Em Carro → Checklist, marque os itens antes de sair (pneus, óleo, água, luzes, combustível, documentos, telemóvel carregado). Fica guardado por dia.', go: 'carro' },
  { q: 'Como cadastro fornecedores e valores?', tags: 'fornecedor shopee tiktok valor por entrega pagamento 3 reais', a: 'Perfil → Fornecedores. Cada fornecedor tem o seu valor por entrega (ex.: Shopee R$ 3,00). As entregas sem fornecedor usam o valor padrão.', go: 'perfil/fornecedores' },
  { q: 'Como mudo o carro ou o consumo?', tags: 'carro modelo consumo km/l ford ka trocar veiculo', a: 'Perfil → Carro e combustível. Escolha o modelo (o consumo vem preenchido) ou escreva o km/L real. Com os abastecimentos lançados o app mostra o consumo medido.', go: 'perfil/carro' },
  { q: 'Os dados ficam guardados nas duas?', tags: 'sincronizar nuvem dados partilhados duas celulares sync supabase backup', a: 'Sim. Tudo fica no telemóvel e sincroniza com a nuvem quando há internet, por isso as duas veem as mesmas entregas e contas. Sem rede continuam a trabalhar e o app envia depois.' },
  { q: 'Como convido a minha irmã?', tags: 'convite código equipe irmã entrar conta', a: 'Em Perfil → Equipe está o código de convite. A outra cria a conta, escolhe “Tenho um código” e escreve-o.', go: 'perfil' },
  { q: 'Como instalo o app no telemóvel?', tags: 'instalar app ícone tela inicial pwa android iphone', a: 'Android (Chrome): menu ⋮ → “Instalar app”. iPhone (Safari): botão Partilhar → “Adicionar ao ecrã principal”. Fica com ícone e abre em ecrã inteiro.' },
  { q: 'Como uso na central multimédia do carro?', tags: 'carro tela multimedia android auto central painel', a: 'Abra o app no navegador da central (ou espelhe o telemóvel). Em ecrãs baixos e largos o app muda sozinho para o modo carro: menu compacto e botões grandes.' },
  { q: 'Dá para navegar dentro do app?', tags: 'navegar no app gps voz carro animado navegação própria seta instrução', a: 'Sim. Na rota, toque em “Navegar no app”: aparece a seta com a próxima curva, a distância e a voz a dizer onde virar, com o carrinho a andar no mapa. Se preferir, os botões Waze e Maps continuam lá. “Simular” mostra o percurso animado.', go: 'rotas/nav' },
  { q: 'O preço da gasolina atualiza sozinho?', tags: 'preço gasolina etanol automático anp atualizar combustível valor posto', a: 'Sim. Uma vez por dia o app busca a média semanal da ANP em Três Lagoas (gasolina, etanol ou diesel, conforme o carro). Dá para desligar ou forçar em Perfil → Carro e combustível. Quando lançam um abastecimento com litros, o app também sugere o preço real pago.', go: 'perfil/carro' },
  { q: 'Quando é o próximo pagamento?', tags: 'pagamento receber quando dia pagamento quanto vou receber semana', a: 'No Início e em Plano → Previsão aparece o próximo pagamento: a data e o valor das entregas do período. O dia do pagamento escolhe-se em Perfil → Ganhos (toda semana ou uma vez por mês).', go: 'plano' },
  { q: 'O app planeja sozinho?', tags: 'previsão plano automático aprender sugestão quantas entregas amanhã 90 pacotes', a: 'Sim. Em Plano → Previsão o app usa o vosso histórico (tempo, km, combustível e lucro por entrega) para sugerir quantas entregas pegar amanhã e mostrar a previsão da semana e do mês face às metas. O controlo “E se pegarem mais?” mostra quanto tempo, gasto e lucro dá com 90, 120…', go: 'plano' },
  { q: 'Como faço o checklist visual do carro?', tags: 'checklist visual óleo água pneu carro 3d capô', a: 'Em Carro → Checklist rápido, toque em cada item (óleo, água, pneus, luzes…). O Ford Ka 3D mostra onde verificar (abre o capô, destaca os pneus) e o item fica marcado.', go: 'carro' },
  { q: 'Como importo várias entregas de uma vez?', tags: 'importar csv planilha lista várias', a: 'Entregas → menu ⋯ → “Importar CSV”. Colunas aceites: nome, telefone, rua, número, bairro, cep, produto, rastreio, fornecedor, data.', go: 'entregas' },
];

export function searchKB(q: string, n = 3): KB[] {
  const words = norm(q).split(/\s+/).filter(w => w.length > 2);
  if (!words.length) return [];
  return KB_ITEMS.map(k => {
    const hay = norm(k.q + ' ' + k.tags);
    let s = 0; for (const w of words) if (hay.includes(w)) s += w.length > 4 ? 2 : 1;
    return { k, s };
  }).filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, n).map(x => x.k);
}
function norm(s: string) { return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }

export const KB_PROMPT = `Você é o B2-Bot, assistente do app B2 Rota usado pelas irmãs Bárbara e Beatriz Amorim para entregas (Shopee, TikTok Shop, Total Express, Amazon…) em Três Lagoas/MS.
Responda SÓ sobre o uso do app e sobre os números delas que vierem no contexto. Se perguntarem outra coisa, diga com gentileza que só ajuda com o B2 Rota.
Fale português do Brasil, frases curtas, tom acolhedor e encorajador. No máximo 5 linhas. Dê o caminho no app (ex.: “Financeiro → + Despesa”).
Nunca invente funções que não estão abaixo.
Funções do app:
${KB_ITEMS.map(k => `- ${k.q} ${k.a}`).join('\n')}`;
