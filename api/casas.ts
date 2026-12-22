import { inflateRawSync } from 'node:zlib';

// Todas as casas de Três Lagoas com posição (IBGE, CNEFE do Censo 2022: dados públicos).
// Serve ao app um índice compacto: rua -> números e coordenadas. O app guarda-o e usa-o
// para localizar as entregas (e para apanhar pontos errados dos outros serviços de mapas).
const SRC = 'https://ftp.ibge.gov.br/Cadastro_Nacional_de_Enderecos_para_Fins_Estatisticos/Censo_Demografico_2022/Arquivos_CNEFE/CSV/Municipio/50_MS/5008305_TRES_LAGOAS.zip';
export const config = { maxDuration: 60 };

function unzipFirst(buf: Buffer): Buffer {
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('zip inválido');
  const c = buf.readUInt32LE(e + 16);
  const method = buf.readUInt16LE(c + 10), csize = buf.readUInt32LE(c + 20), off = buf.readUInt32LE(c + 42);
  const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
  const data = buf.subarray(start, start + csize);
  return method === 0 ? data : inflateRawSync(data);
}

export function buildIndex(csv: string) {
  const lines = csv.split(/\r?\n/);
  const head = lines[0].replace(/^\ufeff/, '').split(';').map(h => h.replace(/"/g, '').trim());
  const col = (n: string) => head.indexOf(n);
  const C = { cep: col('CEP'), loc: col('DSC_LOCALIDADE'), t: col('NOM_TIPO_SEGLOGR'), ti: col('NOM_TITULO_SEGLOGR'), nm: col('NOM_SEGLOGR'), num: col('NUM_ENDERECO'), la: col('LATITUDE'), lo: col('LONGITUDE'), nv: col('NV_GEO_COORD') };
  if ([C.nm, C.num, C.la, C.lo].some(i => i < 0)) throw new Error('colunas: ' + head.join(','));
  const g = new Map<string, Map<number, number[][]>>();
  let used = 0;
  for (let i = 1; i < lines.length; i++) {
    const f = lines[i].split(';'); if (f.length < head.length - 2) continue;
    const v = (k: number) => (k < 0 ? '' : (f[k] || '').replace(/"/g, '').trim());
    const num = +v(C.num), la = +v(C.la).replace(',', '.'), lo = +v(C.lo).replace(',', '.');
    if (!(num > 0) || !la || !lo || +v(C.nv) >= 5) continue;           // sem número ou posição só do setor
    if (la < -20.9 || la > -20.66 || lo < -51.86 || lo > -51.58) continue; // só a cidade
    const key = [[v(C.t), v(C.ti), v(C.nm)].filter(Boolean).join(' '), v(C.loc), v(C.cep)].join('|');
    const m = g.get(key) || g.set(key, new Map()).get(key)!;
    (m.get(num) || m.set(num, []).get(num)!).push([la, lo]); used++;
  }
  const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
  // [rua, bairro, cep, [num, lat, lng, num, lat, lng, ...]]  com lat/lng = -coordenada * 1e5 - origem
  const ruas = [...g].map(([k, m]) => { const [r, b, c] = k.split('|'); return [r, b, c, [...m].sort((a, z) => a[0] - z[0]).flatMap(([n, p]) => [n, Math.round((-med(p.map(x => x[0])) - 20.66) * 1e5), Math.round((-med(p.map(x => x[1])) - 51.58) * 1e5)])]; });
  return { v: 1, fonte: 'IBGE CNEFE 2022', enderecos: used, ruas };
}

let mem: string | null = null;
export async function GET() {
  try {
    if (!mem) {
      const r = await fetch(SRC, { signal: AbortSignal.timeout(50000) });
      if (!r.ok) throw new Error('ibge ' + r.status);
      const raw = unzipFirst(Buffer.from(await r.arrayBuffer()));
      const utf = raw.toString('utf8');
      mem = JSON.stringify(buildIndex(utf.includes('\ufffd') ? raw.toString('latin1') : utf));
    }
    return new Response(mem, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=86400, s-maxage=2592000, stale-while-revalidate=31536000, stale-if-error=31536000' } });
  } catch (e: any) {
    console.error('CASAS_ERR', e?.message);
    return new Response(JSON.stringify({ error: String(e?.message || e).slice(0, 200) }), { status: 502, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  }
}
