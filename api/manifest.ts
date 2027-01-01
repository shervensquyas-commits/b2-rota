import { complete, json, respFila } from './_lib/llm.js';

// Lê fotos de romaneios / listas de rota (CAF Consolidada da Total Express, Loggi, Shopee SPX, Amazon...)
const SYSTEM = `Você lê fotos (ou partes de fotos) de listas de entregas de transportadoras brasileiras (ex.: "CAF Consolidada" da Total Express, romaneios, manifestos).
Cada linha da tabela é UMA entrega. Extraia TODAS as linhas visíveis e completas, na ordem, sem pular nenhuma.
Responda só com JSON compacto, neste formato exato (cada linha é uma lista, para ser rápido):
{"d":"YYYY-MM-DD ou vazio","c":"transportadora ou vazio","m":"motorista ou vazio","t":total de entregas do cabeçalho ou 0,
 "r":[[nº da linha,"AWB/rastreio","destinatário","embarcador",peso kg,"rua sem número","número","complemento","bairro"]]}
Regras: o endereço vem como "Rua X, 123 / Bairro"; separe rua, número e bairro. "Av." = "Avenida". Copie o destinatário como está (mesmo abreviado). Linha cortada pela borda da foto: ignore. Ilegível: string vazia. Não invente. 17/12/26 = 2026-12-17.`;

/** Lê o JSON mesmo se vier cortado no fim (aproveita as linhas completas). */
function parseLoose(text: string): any {
  const m = text.match(/\{[\s\S]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch { /* cortado: recupera abaixo */ } }
  const head: any = {};
  for (const k of ['d', 'c', 'm']) { const x = text.match(new RegExp(`"${k}"\\s*:\\s*"([^"]*)"`)); if (x) head[k] = x[1]; }
  const t = text.match(/"t"\s*:\s*(\d+)/); if (t) head.t = +t[1];
  head.r = [];
  for (const row of text.matchAll(/\[\s*(\d+)\s*,\s*"[^\]]*?\]/g)) { try { head.r.push(JSON.parse(row[0])); } catch { /* linha cortada */ } }
  return head;
}

export async function POST(req: Request) {
  try {
    const { images, page, pages, fila } = await req.json();
    if (!Array.isArray(images) || !images.length || images.length > 6) return json({ error: 'envie de 1 a 6 fotos' }, 400);
    const parts: any[] = images.filter((i: any) => typeof i?.data === 'string' && i.data.length < 7_000_000)
      .map((i: any) => ({ type: 'image', mime: /^image\/(jpeg|png|webp)$/.test(i.mime) ? i.mime : 'image/jpeg', data: i.data }));
    parts.push({ type: 'text', text: page && pages
      ? `Esta imagem é a parte ${page} de ${pages} da mesma lista (a numeração continua entre partes). Extraia TODAS as linhas completas desta parte.`
      : `São ${parts.length} página(s) da mesma lista. Extraia todas as entregas de todas as páginas.` });
    const t0 = Date.now();
    // limite curto: uma meia página tem ~25 linhas (~2 mil tokens); evita a IA ficar a repetir até ao máximo
    const text = await complete(SYSTEM, [{ role: 'user', content: parts }], 3500, req, true, 'lite', !!fila);
    const j = parseLoose(text);
    // formato compacto → formato do app
    const rows = (j.r || []).filter(Array.isArray).map((a: any[]) => ({ n: a[0], tracking: a[1], customer: a[2], shipper: a[3], weight: a[4], street: a[5], number: a[6], complement: a[7], district: a[8], city: '', type: '' }));
    // tira repetições (quando o modelo entra em ciclo e repete linhas)
    const seen = new Set<string>(); const uniq = rows.filter((r: any) => { const k = String(r.tracking || '') + '|' + r.n; if (seen.has(k)) return false; seen.add(k); return true; });
    console.log(`manifest parte ${page}/${pages}: ${uniq.length} linhas em ${Date.now() - t0} ms (${text.length} chars)`);
    if (!uniq.length && !j.d) return json({ error: 'sem dados' }, 422);
    return json({ date: j.d ?? '', carrier: j.c ?? '', driver: j.m ?? '', total: j.t ?? 0, rows: uniq });
  } catch (e: any) {
    const f = respFila(e); if (f) return f;
    const msg = String(e?.message || e);
    return json({ error: msg.includes('no_ai_credentials') ? 'IA não configurada' : 'falha ao ler', detail: msg.slice(0, 200) }, msg.includes('no_ai_credentials') ? 503 : 500);
  }
}
