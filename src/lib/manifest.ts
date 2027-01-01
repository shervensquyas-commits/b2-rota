// Leitura de listas de rota (CAF Consolidada Total Express, romaneios): várias entregas por foto.
import { blobToBase64 } from './label';

export interface ManifestRow {
  n: number; tracking: string; customer: string; shipper: string; weight: number;
  street: string; number: string; complement: string; district: string; city: string; type: string; page?: number;
}
export interface Manifest { date: string; carrier: string; driver: string; total: number; rows: ManifestRow[]; source: 'ia' | 'ocr'; failedPages?: number[] }

export interface Progress { pct: number; label: string; fase: 0 | 1 | 2; lidas?: number; fila?: { ate: number; dia?: boolean } | null }

/** Corta a foto em duas partes com sobreposição: cada pedido à IA fica com metade das linhas (2× mais rápido). */
async function halves(b: Blob): Promise<Blob[]> {
  try {
    const bmp = await createImageBitmap(b);
    const { width: w, height: h } = bmp;
    if (h < 900) return [b];
    const cut = async (y0: number, y1: number) => {
      const c = document.createElement('canvas'); c.width = w; c.height = Math.round(y1 - y0);
      c.getContext('2d')!.drawImage(bmp, 0, y0, w, y1 - y0, 0, 0, w, y1 - y0);
      return new Promise<Blob>((res, rej) => c.toBlob(x => (x ? res(x) : rej(new Error('crop'))), 'image/jpeg', 0.88));
    };
    const out = [await cut(0, h * 0.58), await cut(h * 0.42, h)];
    bmp.close?.();
    return out;
  } catch { return [b]; }
}

export async function readManifest(imgs: Blob[], onProgress?: (p: Progress) => void): Promise<Manifest> {
  let fase: 0 | 1 | 2 = 0, lidas = 0, fila: { ate: number; dia?: boolean } | null = null;
  const report = (pct: number, label: string) => onProgress?.({ pct: Math.max(0, Math.min(100, Math.round(pct))), label, fase, lidas, fila });
  if (navigator.onLine) {
    try {
      report(2, 'Preparando as páginas…');
      const parts: { blob: Blob; page: number }[] = [];
      for (let i = 0; i < imgs.length; i++) for (const h of await halves(imgs[i])) parts.push({ blob: h, page: i + 1 });
      fase = 1;
      const results: (any | null)[] = new Array(parts.length).fill(null);
      const started: number[] = new Array(parts.length).fill(0);
      const finished: boolean[] = new Array(parts.length).fill(false);
      const EXPECT = 22000; // ms típicos por parte; serve só para a barra andar
      const tick = setInterval(() => {
        const now = Date.now();
        const sum = parts.reduce((a, _, i) => a + (finished[i] ? 1 : started[i] ? Math.min(0.92, (now - started[i]) / EXPECT) : 0), 0);
        const doneN = finished.filter(Boolean).length;
        report(5 + (sum / parts.length) * 90, `Lendo com IA · ${imgs.length} ${imgs.length === 1 ? 'página' : 'páginas'} · ${doneN} de ${parts.length} partes prontas`);
      }, 400);
      const one = async (i: number) => {
        started[i] = Date.now();
        const data = await blobToBase64(parts[i].blob);
        let esperas = 0;
        for (let tries = 0; tries < 2 && !results[i]; tries++) {
          try {
            const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 170000);
            const r = await fetch('/api/manifest', { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ images: [{ mime: 'image/jpeg', data }], fila: esperas < 5, page: i + 1, pages: parts.length }) });
            clearTimeout(t);
            const j = r.status === 429 ? await r.json().catch(() => null) : null;
            if (j?.dia) { fila = { ate: 0, dia: true }; break; }
            if (j && esperas < 5) { esperas++; tries--; const ms = Math.min(60, Number(j.espera) || 15) * 1000 + Math.random() * 1500; fila = { ate: Math.max(fila?.ate || 0, Date.now() + ms) }; await new Promise(f => setTimeout(f, ms)); started[i] = Date.now(); continue; }
            if (r.ok) { results[i] = await r.json(); lidas += (results[i].rows || []).length; if (fila && Date.now() > fila.ate) fila = null; } else if (!tries) await new Promise(f => setTimeout(f, 4000 + Math.random() * 4000));
          } catch { /* tenta outra vez */ }
        }
        finished[i] = true;
      };
      const queue = parts.map((_, i) => i);
      try { await Promise.all([0, 1, 2].map(async () => { while (queue.length) await one(queue.shift()!); })); }
      finally { clearInterval(tick); }
      fase = 2; report(96, 'Conferindo repetidas…');
      const ok = results.filter(Boolean) as any[];
      if (ok.length) {
        const seen = new Set<string>();
        const rows: ManifestRow[] = [];
        results.forEach((j, pi) => {
          if (!j) return;
          for (const raw of j.rows || []) {
            const x = clean(raw);
            if (!x.street && !x.tracking) continue;
            const k = x.tracking ? 't:' + x.tracking.toUpperCase() : `n:${x.n}:${x.street}:${x.number}`;
            if (seen.has(k)) continue; // a mesma linha aparece em duas partes (sobreposição)
            seen.add(k); rows.push({ ...x, page: parts[pi].page });
          }
        });
        rows.sort((a, b) => (a.n || 9999) - (b.n || 9999));
        const head = ok.find(j => j.date) || ok[0];
        const total = Math.max(...ok.map(j => Number(j.total) || 0));
        const failed = [...new Set(results.map((r, i) => (r ? 0 : parts[i].page)).filter(Boolean))];
        report(100, `${rows.length} entregas lidas`);
        if (rows.length) return { date: normDate(head.date), carrier: ok.find(j => j.carrier)?.carrier || '', driver: ok.find(j => j.driver)?.driver || '', total, rows, source: 'ia', failedPages: failed };
      }
    } catch { /* cai para o OCR local */ }
  }
  const { createWorker } = await import('tesseract.js');
  let page = 0;
  const w = await createWorker('por', 1, { logger: (m: any) => { if (m.status === 'recognizing text') report(((page + (m.progress || 0)) / imgs.length) * 100, `Sem internet: a ler página ${page + 1} de ${imgs.length} no celular`); } });
  try {
    let text = '';
    for (page = 0; page < imgs.length; page++) { report((page / imgs.length) * 100, `Sem internet: a ler página ${page + 1} de ${imgs.length} no celular`); text += '\n' + (await w.recognize(imgs[page])).data.text; }
    report(100, 'Leitura terminada');
    return parseManifestText(text);
  } finally { await w.terminate(); }
}

const s = (v: any) => (v == null ? '' : String(v).trim());
function clean(r: any): ManifestRow {
  let street = s(r.street).replace(/^Av\.?\s/i, 'Avenida ').replace(/^R\.\s/i, 'Rua ');
  return { n: Number(r.n) || 0, tracking: s(r.tracking).replace(/\s/g, ''), customer: s(r.customer), shipper: s(r.shipper), weight: Number(String(r.weight).replace(',', '.')) || 0,
    street, number: s(r.number), complement: s(r.complement), district: s(r.district), city: s(r.city), type: s(r.type) };
}
function normDate(d: string) {
  const v = s(d); if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const m = v.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/); if (!m) return '';
  return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

// Sem internet: OCR + regras para o formato "Nº TIPO SERV ROTA AWB PESO EMBARCADOR DESTINATÁRIO ENDEREÇO"
const STREET = /\b((?:Rua|R\.|Avenida|Av\.|Travessa|Tv\.|Alameda|Rodovia|Estrada|Pra[cç]a)\s[^,\n]+?)(?:,\s*(\d{1,5}|s\/?n)\s*(?:[-–]\s*([^/\n]+?))?\s*(?:\/\s*([^\n]+))?|\s+[-–]\s+([^\n]+)|$)/i;
export function parseManifestText(text: string): Manifest {
  const lines = text.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const rows: ManifestRow[] = [];
  const dm = text.match(/(\d{2}\/\d{2}\/\d{2,4})\s*\n?\s*TLS/) || text.match(/\b(\d{2}\/\d{2}\/\d{2})\b/);
  for (const l of lines) {
    const a = l.match(STREET);
    const awb = l.match(/\b([A-Z]{4}\d{8,}[A-Za-z]*|[A-Z]{3,5}\d{9,}[A-Z]*)\b/);
    if (!a || !awb) continue;
    const before = l.slice(0, a.index).trim();
    const n = Number((l.match(/^(\d{1,3})\s/) || [])[1]) || rows.length + 1;
    const afterAwb = before.slice(before.indexOf(awb[1]) + awb[1].length).trim();
    const wm = afterAwb.match(/^([\d.,]+)\s+(.*)$/);
    const rest = wm ? wm[2] : afterAwb;
    // embarcador e destinatário estão juntos; o destinatário costuma ser as 2 últimas palavras
    const words = rest.split(' ');
    const customer = words.slice(-2).join(' ');
    rows.push(clean({ n, tracking: awb[1], customer, shipper: words.slice(0, -2).join(' '), weight: wm ? wm[1] : 0,
      street: a[1], number: a[2] || '', complement: a[3] || a[5] || '', district: (a[4] || '').replace(/\s*\/.*$/, ''), type: (l.match(/\b(B2C|B2B)\b/) || [])[1] || '' }));
  }
  const tot = text.match(/Total\s*\n?[^\d]{0,40}(\d{1,3})\b/);
  return { date: dm ? normDate(dm[1]) : '', carrier: /total/i.test(text) ? 'Total Express' : '', driver: '', total: tot ? Number(tot[1]) : 0, rows, source: 'ocr' };
}
