// Preço médio semanal dos combustíveis na cidade pedida (?cidade=&uf=; padrão Três Lagoas/MS) (ANP — Levantamento de Preços).
// Lê a planilha "resumo semanal" mais recente publicada no gov.br e devolve
// gasolina comum, etanol e diesel do município (ou a média de MS, se a cidade
// não estiver na semana). Fica em cache na Vercel por 12 h.
import * as XLSX from 'xlsx';

const PAGE = 'https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/precos/levantamento-de-precos-de-combustiveis-ultimas-semanas-pesquisadas';
const norm = (s: any) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();

function json(data: unknown, status = 200, cache = true) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache ? 'public, s-maxage=43200, stale-while-revalidate=86400' : 'no-store' } });
}

function pick(rows: any[][], city: string | null, state: string) {
  const stOk = (v: any) => { const x = norm(v); return x === state || x === UFS[state]; }; // aceita sigla ou nome do estado
  // encontra a linha de cabeçalho
  let h = -1;
  for (let i = 0; i < Math.min(rows.length, 30); i++) { const r = rows[i].map(norm); if (r.some(c => c.includes('PRODUTO')) && r.some(c => c.includes('PRECO MEDIO REVENDA'))) { h = i; break; } }
  if (h < 0) return null;
  const head = rows[h].map(norm);
  const col = (re: RegExp) => head.findIndex(c => re.test(c));
  const cProd = col(/PRODUTO/), cPrice = col(/PRECO MEDIO REVENDA/), cMun = col(/MUNICIPIO/), cUf = col(/^ESTADO|^UF/), cIni = col(/DATA INICIAL/), cFim = col(/DATA FINAL/), cN = col(/NUMERO DE POSTOS/);
  const out: Record<string, { price: number; postos?: number }> = {}; let from = '', to = '';
  for (const r of rows.slice(h + 1)) {
    if (city && cMun >= 0 && norm(r[cMun]) !== city) continue;
    if (cUf >= 0 && !stOk(r[cUf])) continue;
    const prod = norm(r[cProd]); const price = Number(String(r[cPrice]).replace(',', '.'));
    if (!Number.isFinite(price) || price <= 0) continue;
    const key = prod.includes('GASOLINA COMUM') ? 'gasolina' : prod.includes('GASOLINA ADITIVADA') ? 'gasolinaAditivada' : prod.includes('ETANOL') ? 'etanol' : prod.includes('DIESEL S10') ? 'dieselS10' : prod.includes('DIESEL') ? 'diesel' : prod.includes('GNV') ? 'gnv' : '';
    if (!key) continue;
    out[key] = { price: Math.round(price * 100) / 100, postos: cN >= 0 ? Number(r[cN]) || undefined : undefined };
    const d = (v: any) => (v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === 'number' ? new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10) : String(v || '').slice(0, 10));
    if (cIni >= 0) from = d(r[cIni]); if (cFim >= 0) to = d(r[cFim]);
  }
  return Object.keys(out).length ? { prices: out, from, to } : null;
}

const UFS: Record<string, string> = { AC: 'ACRE', AL: 'ALAGOAS', AP: 'AMAPA', AM: 'AMAZONAS', BA: 'BAHIA', CE: 'CEARA', DF: 'DISTRITO FEDERAL', ES: 'ESPIRITO SANTO', GO: 'GOIAS', MA: 'MARANHAO', MT: 'MATO GROSSO', MS: 'MATO GROSSO DO SUL', MG: 'MINAS GERAIS', PA: 'PARA', PB: 'PARAIBA', PR: 'PARANA', PE: 'PERNAMBUCO', PI: 'PIAUI', RJ: 'RIO DE JANEIRO', RN: 'RIO GRANDE DO NORTE', RS: 'RIO GRANDE DO SUL', RO: 'RONDONIA', RR: 'RORAIMA', SC: 'SANTA CATARINA', SP: 'SAO PAULO', SE: 'SERGIPE', TO: 'TOCANTINS' };

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const city = norm(q.get('cidade') || 'TRES LAGOAS');
  const uf = norm(q.get('uf') || 'MS');
  const stateName = UFS[uf] || uf;
  try {
    const html = await (await fetch(PAGE, { headers: { 'user-agent': 'Mozilla/5.0 (B2 Rota; precos ANP)' } })).text();
    const links = [...html.matchAll(/href="([^"]+?\.xlsx)"/gi)].map(m => m[1]).filter(u => /resumo_semanal|semanal.*lpc|lpc.*semanal/i.test(u));
    if (!links.length) return json({ ok: false, error: 'planilha da ANP não encontrada' }, 200, false);
    const url = new URL(links[0], PAGE).href;
    const buf = new Uint8Array(await (await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (B2 Rota)' } })).arrayBuffer());
    const wb = XLSX.read(buf, { type: 'array', cellDates: true });
    const sheet = (re: RegExp) => wb.SheetNames.find(n => re.test(norm(n)));
    const rowsOf = (n?: string) => (n ? (XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }) as any[][]) : []);
    const mun = pick(rowsOf(sheet(/MUNIC/)), city, uf);
    if (mun) return json({ ok: true, level: 'municipio', city: q.get('cidade') || 'Três Lagoas', ...mun, source: url });
    const est = pick(rowsOf(sheet(/ESTADO/)), null, uf);
    if (est) return json({ ok: true, level: 'estado', city: `${stateName} (média)`, ...est, source: url });
    return json({ ok: false, error: 'cidade não encontrada na planilha', sheets: wb.SheetNames, source: url }, 200, false);
  } catch (e: any) {
    return json({ ok: false, error: String(e?.message || e).slice(0, 160) }, 200, false);
  }
}
