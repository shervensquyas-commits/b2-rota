import { complete, json } from './_lib/llm.js';

// Lê fotos de romaneios / listas de rota (CAF Consolidada da Total Express, Loggi, Shopee SPX, Amazon...)
const SYSTEM = `Você lê fotos de listas de entregas de transportadoras brasileiras (ex.: "CAF Consolidada" da Total Express, romaneios, manifestos).
Cada linha da tabela é UMA entrega. Extraia TODAS as linhas, na ordem, sem pular nenhuma.
Responda só com JSON, sem texto à volta:
{"date":"YYYY-MM-DD ou vazio","carrier":"Total Express | Loggi | ... ou vazio","driver":"nome do motorista ou vazio","total":número de entregas indicado no cabeçalho ou 0,
 "rows":[{"n":número da linha,"tracking":"código AWB/rastreio","customer":"destinatário (como está, mesmo abreviado)","shipper":"embarcador/loja","weight":peso em kg ou 0,"street":"logradouro sem número","number":"número","complement":"complemento/referência","district":"bairro","city":"cidade ou vazio","type":"B2C/B2B/CARD..."}]}
Regras: o endereço costuma vir como "Rua X, 123 / Bairro"; separe rua, número e bairro. Leia "Av." como "Avenida". Não invente: se algo estiver ilegível, deixe vazio. Datas como 17/12/26 viram 2026-12-17.`;

export async function POST(req: Request) {
  try {
    const { images, page, pages } = await req.json();
    if (!Array.isArray(images) || !images.length || images.length > 6) return json({ error: 'envie de 1 a 6 fotos' }, 400);
    const parts: any[] = images.filter((i: any) => typeof i?.data === 'string' && i.data.length < 7_000_000)
      .map((i: any) => ({ type: 'image', mime: /^image\/(jpeg|png|webp)$/.test(i.mime) ? i.mime : 'image/jpeg', data: i.data }));
    parts.push({ type: 'text', text: page && pages
      ? `Esta é a página ${page} de ${pages} da mesma lista (as páginas continuam a numeração). Extraia TODAS as linhas desta página, da primeira à última, mesmo as que estão perto do rodapé ou meio cortadas.`
      : `São ${parts.length} página(s) da mesma lista. Extraia todas as entregas de todas as páginas.` });
    const text = await complete(SYSTEM, [{ role: 'user', content: parts }], 12000, req);
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) return json({ error: 'sem dados' }, 422);
    return json(JSON.parse(m[0]));
  } catch (e: any) {
    const msg = String(e?.message || e);
    return json({ error: msg.includes('no_ai_credentials') ? 'IA não configurada' : 'falha ao ler', detail: msg.slice(0, 200) }, msg.includes('no_ai_credentials') ? 503 : 500);
  }
}
