import { complete, json, respFila } from './_lib/llm.js';

const SYSTEM = `Você lê fotos de etiquetas de envio brasileiras (Shopee/SPX, TikTok Shop, Total Express, Amazon, Mercado Livre, Correios, J&T, Loggi).
Extraia APENAS os dados do DESTINATÁRIO (nunca do remetente/vendedor).
Responda só com um objeto JSON, sem texto à volta, com estas chaves (string vazia quando não existir):
{"customer":"nome do destinatário","phone":"telefone com DDD","street":"logradouro sem número","number":"número ou S/N","complement":"complemento/apto/referência","district":"bairro","city":"cidade","cep":"8 dígitos","product":"produto/conteúdo se aparecer","tracking":"código de rastreio","supplier":"plataforma (Shopee, TikTok Shop, Total Express, Amazon…)","packages":1}
Não invente: se um campo estiver ilegível, deixe vazio.`;

export async function POST(req: Request) {
  try {
    const { image, mime, fila } = await req.json();
    if (!image || typeof image !== 'string' || image.length > 6_000_000) return json({ error: 'imagem inválida' }, 400);
    const text = await complete(SYSTEM, [{ role: 'user', content: [
      { type: 'image', mime: /^image\/(jpeg|png|webp)$/.test(mime) ? mime : 'image/jpeg', data: image },
      { type: 'text', text: 'Extraia os dados do destinatário desta etiqueta.' },
    ] }], 600, req, true, true, !!fila);
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) return json({ error: 'sem dados' }, 422);
    return json(JSON.parse(m[0]));
  } catch (e: any) {
    const f = respFila(e); if (f) return f;
    const msg = String(e?.message || e);
    console.log('LABEL_ERR', msg.slice(0, 300));
    return json({ error: msg.includes('no_ai_credentials') ? 'IA não configurada' : 'falha ao ler' }, msg.includes('no_ai_credentials') ? 503 : 500);
  }
}
