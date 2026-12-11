import { TL_BBOX } from './cars';
import { db } from './db';

export const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const CACHE = 'b2-mapa';

function lng2x(lng: number, z: number) { return Math.floor(((lng + 180) / 360) * 2 ** z); }
function lat2y(lat: number, z: number) {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
}

export function tileList(bbox = TL_BBOX, zMin = 8, zMax = 14) {
  const [w, s, e, n] = bbox;
  const out: [number, number, number][] = [];
  for (let z = zMin; z <= zMax; z++) {
    for (let x = lng2x(w, z); x <= lng2x(e, z); x++) for (let y = lat2y(n, z); y <= lat2y(s, z); y++) out.push([z, x, y]);
  }
  return out;
}

export interface OfflineStatus { at: string; tiles: number; bytes: number }
export async function offlineStatus(): Promise<OfflineStatus | null> {
  return (await db.meta.get('map-offline'))?.value ?? null;
}

// Baixa o mapa de Três Lagoas (ruas, nomes, ícones) para funcionar sem internet.
export async function downloadRegion(onProgress: (done: number, total: number) => void, signal?: AbortSignal) {
  if (!('caches' in window)) throw new Error('Este navegador não permite guardar o mapa.');
  const cache = await caches.open(CACHE);
  const get = async (url: string) => {
    const hit = await cache.match(url);
    if (hit) return hit.clone();
    const r = await fetch(url, { signal, mode: 'cors' });
    if (!r.ok) throw new Error('Falha ao baixar ' + url);
    await cache.put(url, r.clone());
    return r;
  };
  const style = await (await fetch(STYLE_URL, { signal })).json();
  await cache.put(STYLE_URL, new Response(JSON.stringify(style), { headers: { 'Content-Type': 'application/json' } }));
  const urls = new Set<string>();
  let tileTpl = '';
  for (const src of Object.values<any>(style.sources || {})) {
    if (src.type !== 'vector') continue;
    if (src.url) {
      const tj = await (await get(src.url)).json();
      tileTpl = tj.tiles?.[0] || '';
    } else if (src.tiles) tileTpl = src.tiles[0];
  }
  if (!tileTpl) throw new Error('Mapa indisponível agora. Tente de novo com internet.');
  for (const [z, x, y] of tileList()) urls.add(tileTpl.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)));
  // letras (rótulos) e ícones
  const fonts = new Set<string>();
  JSON.stringify(style.layers).replace(/"text-font":\s*\[([^\]]*)\]/g, (_, f) => { fonts.add(String(f).replace(/"/g, '').split(',').map((s: string) => s.trim()).join(',')); return ''; });
  if (style.glyphs) for (const f of fonts) for (const r of ['0-255', '256-511', '8192-8447']) urls.add(style.glyphs.replace('{fontstack}', encodeURIComponent(f)).replace('{range}', r));
  if (style.sprite) {
    const sp = Array.isArray(style.sprite) ? style.sprite.map((s: any) => s.url) : [style.sprite];
    for (const s of sp) for (const suf of ['.json', '.png', '@2x.json', '@2x.png']) urls.add(s + suf);
  }
  const list = [...urls];
  let done = 0, bytes = 0, failed = 0;
  const worker = async () => {
    while (list.length) {
      if (signal?.aborted) throw new DOMException('cancelado', 'AbortError');
      const u = list.pop()!;
      try { const r = await get(u); bytes += Number(r.headers.get('content-length')) || 0; } catch (e: any) { if (e?.name === 'AbortError') throw e; failed++; }
      done++; onProgress(done, urls.size);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  const st: OfflineStatus = { at: new Date().toISOString(), tiles: urls.size - failed, bytes };
  await db.meta.put({ key: 'map-offline', value: st });
  return { ...st, failed };
}

export async function clearRegion() {
  if ('caches' in window) await caches.delete(CACHE);
  await db.meta.delete('map-offline');
}
