// Leitura de listas de rota (CAF Consolidada Total Express, romaneios): várias entregas por foto.
import { blobToBase64 } from './label';

export interface ManifestRow {
  n: number; tracking: string; customer: string; shipper: string; weight: number;
  street: string; number: string; complement: string; district: string; city: string; type: string; page?: number;
}
export interface Manifest { date: string; carrier: string; driver: string; total: number; rows: ManifestRow[]; source: 'ia' | 'ocr'; failedPages?: number[] }

export async function readManifest(imgs: Blob[], onStage?: (s: string) => void): Promise<Manifest> {
  if (navigator.onLine) {
    try {
      // uma página por pedido (em paralelo, 3 de cada vez): cada folha fica com a resposta inteira
      // só para si, sem cortar linhas no fim, e as páginas seguintes continuam a numeração.
      const results: (any | null)[] = new Array(imgs.length).fill(null);
      let done = 0;
      onStage?.(`A ler ${imgs.length} ${imgs.length === 1 ? 'página' : 'páginas'} com IA…`);
      const one = async (i: number) => {
        const data = await blobToBase64(imgs[i]);
        for (let tries = 0; tries < 2 && !results[i]; tries++) {
          try {
            const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 75000);
            const r = await fetch('/api/manifest', { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ images: [{ mime: imgs[i].type || 'image/jpeg', data }], page: i + 1, pages: imgs.length }) });
            clearTimeout(t);
            if (r.ok) results[i] = await r.json();
          } catch { /* tenta outra vez */ }
        }
        done++; onStage?.(`A ler com IA… ${done} de ${imgs.length}`);
      };
      const queue = imgs.map((_, i) => i);
      await Promise.all([0, 1, 2].map(async () => { while (queue.length) await one(queue.shift()!); }));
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
            if (seen.has(k)) continue; // a mesma linha aparece em duas fotos (sobreposição)
            seen.add(k); rows.push({ ...x, page: pi + 1 } as ManifestRow);
          }
        });
        rows.sort((a, b) => (a.n || 9999) - (b.n || 9999));
        const head = ok.find(j => j.date) || ok[0];
        const total = Math.max(...ok.map(j => Number(j.total) || 0));
        const failed = results.map((r, i) => (r ? 0 : i + 1)).filter(Boolean);
        if (rows.length) return { date: normDate(head.date), carrier: ok.find(j => j.carrier)?.carrier || '', driver: ok.find(j => j.driver)?.driver || '', total, rows, source: 'ia', failedPages: failed };
      }
    } catch { /* cai para o OCR local */ }
  }
  const { createWorker } = await import('tesseract.js');
  const w = await createWorker('por');
  try {
    let text = '';
    for (let i = 0; i < imgs.length; i++) { onStage?.(`A ler página ${i + 1} de ${imgs.length} no telemóvel…`); text += '\n' + (await w.recognize(imgs[i])).data.text; }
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
