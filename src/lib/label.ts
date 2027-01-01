// Leitura de etiquetas (Shopee/SPX, TikTok Shop, Total Express, Amazon, Correios, J&T…)
// 1) Com internet: a foto vai para /api/label (IA de visão) e volta em campos.
// 2) Sem internet: OCR no próprio celular (Tesseract) + regras abaixo.
import { onlyDigits } from './format';
import { semUF } from './cidade';

export interface LabelFields {
  customer: string; phone: string; street: string; number: string; complement: string; district: string;
  city: string; cep: string; product: string; tracking: string; supplier: string; packages: number; confidence: 'alta' | 'media' | 'baixa'; source: 'ia' | 'ocr' | 'texto';
}

const EMPTY: LabelFields = { customer: '', phone: '', street: '', number: '', complement: '', district: '', city: '', cep: '', product: '', tracking: '', supplier: '', packages: 1, confidence: 'baixa', source: 'texto' };

export async function blobToBase64(b: Blob): Promise<string> {
  const buf = new Uint8Array(await b.arrayBuffer());
  let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function readLabel(img: Blob, onStage?: (s: string) => void): Promise<LabelFields> {
  if (navigator.onLine) {
    try {
      onStage?.('Lendo a etiqueta com IA…');
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 48000);
      // foto menor = envio e leitura muito mais rápidos (o texto da etiqueta continua legível)
      let small: Blob = img;
      try { const { compressImage } = await import('../components/ui'); small = await compressImage(img, 1600, 0.82); } catch { /* usa a original */ }
      const image = await blobToBase64(small), pede = (fila: boolean) => fetch('/api/label', { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image, mime: small.type || 'image/jpeg', fila }) });
      let r = await pede(true);
      if (r.status === 429) { // fila do minuto: espera pouco e diz porquê; se for longa ou do dia, lê no celular
        const j = await r.json().catch(() => ({})), s = Number(j.espera) || 10;
        if (!j.dia && s <= 15) { for (let k = s; k > 0; k--) { onStage?.(`Leitura com fila: sua vez em ${k} s…`); await new Promise(f => setTimeout(f, 1000)); } onStage?.('Lendo a etiqueta com IA…'); r = await pede(false); }
      }
      clearTimeout(t);
      if (r.ok) {
        const j = await r.json();
        return { ...EMPTY, ...clean(j), packages: Math.max(1, Number(j.packages) || 1), confidence: 'alta', source: 'ia' };
      }
    } catch { /* cai para o OCR local */ }
  }
  onStage?.(navigator.onLine ? 'Lendo aqui no celular…' : 'Lendo no celular (sem internet)…');
  const { createWorker } = await import('tesseract.js');
  // sem os ficheiros da leitura guardados, o leitor pode nunca responder: desiste e deixa a pessoa escrever
  const w = await Promise.race([createWorker('por'), new Promise<never>((_, nao) => setTimeout(() => nao(new Error('ocr')), 20000))]);
  try {
    const { data } = await w.recognize(img);
    const f = parseLabelText(data.text);
    return { ...f, source: 'ocr' };
  } finally { await w.terminate(); }
}

function clean(j: any): Partial<LabelFields> {
  const s = (v: any) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v));
  return {
    customer: s(j.customer), phone: s(j.phone), street: s(j.street), number: s(j.number), complement: s(j.complement),
    district: s(j.district), city: semUF(s(j.city)), cep: onlyDigits(s(j.cep)).slice(0, 8), product: s(j.product), tracking: s(j.tracking), supplier: s(j.supplier),
  };
}

const STREET_RE = /\b(rua|r\.|av\.?|avenida|travessa|tv\.?|alameda|al\.|rodovia|rod\.|estrada|praça|pça|largo|via|conjunto)\b/i;

export function parseLabelText(raw: string): LabelFields {
  const text = raw.replace(/\r/g, '').replace(/[|]/g, ' ');
  const lines = text.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const f: LabelFields = { ...EMPTY };
  let hits = 0;

  // ignora o bloco do remetente
  const lower = lines.map(l => l.toLowerCase());
  let start = lower.findIndex(l => /destinat[aá]rio|entregar para|para:|recebedor|comprador/.test(l));
  const remIdx = lower.findIndex(l => /remetente|vendedor|de:/.test(l));
  let block = lines;
  if (start >= 0) {
    const end = remIdx > start ? remIdx : lines.length;
    block = lines.slice(start, end);
  } else if (remIdx >= 0) {
    block = lines.filter((_, i) => i < remIdx || i > remIdx + 4);
  }
  const joined = block.join('\n');

  const allText = lines.join('\n');
  const cep = joined.match(/\b(\d{5})-?\s?(\d{3})\b/) || allText.match(/\b(7\d{4})-?\s?(\d{3})\b/);
  if (cep) { f.cep = cep[1] + cep[2]; hits++; }

  const phone = joined.match(/(?:\+?55\s?)?\(?\b(\d{2})\)?\s?(9?\s?\d{4})[-\s]?(\d{4})\b/);
  if (phone) { f.phone = `(${phone[1]}) ${phone[2].replace(/\s/g, '')}-${phone[3]}`; hits++; }

  const track = allText.match(/\b(BR\d{10,}[A-Z]?|SPX\w{8,}|AMZ\w{8,}|TX\d{6,}\w*|[A-Z]{2}\d{9}[A-Z]{2}|JT\d{10,}|TK\w{10,}|LP\d{10,})\b/);
  if (track) { f.tracking = track[1]; hits++; }

  // nome: linha após "Destinatário" (ou na mesma linha)
  if (start >= 0) {
    const same = lines[start].split(/destinat[aá]rio\s*:?|para\s*:|recebedor\s*:?/i)[1]?.trim();
    const cand = same && same.length > 3 ? same : lines[start + 1];
    if (cand && !/\d{4}/.test(cand) && !STREET_RE.test(cand)) { f.customer = titleCase(cand.replace(/^nome\s*:?/i, '').trim()); hits++; }
  }

  // morada
  const addr = block.find(l => STREET_RE.test(l)) || lines.find(l => STREET_RE.test(l));
  if (addr) {
    const a = addr.replace(/^(endere[cç]o|end\.?)\s*:?/i, '').trim();
    const m = a.match(/^(.*?)[,\s]+(?:n[º°o.]?\s*)?(\d{1,5}|s\/?n)\b(.*)$/i);
    if (m) {
      f.street = titleCase(m[1].replace(/[,-]\s*$/, '').trim());
      f.number = m[2].toUpperCase() === 'SN' || /s\/?n/i.test(m[2]) ? 'S/N' : m[2];
      const rest = m[3].replace(/^[\s,-]+/, '');
      const parts = rest.split(/\s+-\s+|,\s*/).map(s => s.trim()).filter(Boolean);
      if (parts.length) {
        const bairroIdx = parts.findIndex(p => /bairro|jd\.?|jardim|vila|vl\.|centro|parque|conj|residencial|setor/i.test(p));
        if (bairroIdx >= 0) { f.district = titleCase(parts[bairroIdx].replace(/^bairro\s*:?/i, '')); parts.splice(bairroIdx, 1); }
        if (parts.length) f.complement = parts.join(', ');
      }
    } else f.street = titleCase(a);
    hits++;
  }
  if (!f.district) {
    const b = block.find(l => /^bairro\s*:?/i.test(l)) || block.find(l => /\b(jardim|jd\.|vila|centro|parque|residencial|conjunto)\b/i.test(l) && !STREET_RE.test(l));
    if (b) f.district = titleCase(b.replace(/^bairro\s*:?/i, '').split(/[-,]/)[0].trim());
  }
  const cityLine = block.find(l => /tr[eê]s lagoas|\/\s?ms\b|-\s?ms\b/i.test(l));
  f.city = cityLine && /tr[eê]s lagoas/i.test(cityLine) ? 'Três Lagoas' : cityLine ? titleCase(cityLine.split(/[-/]/)[0].replace(/\d{5}-?\d{3}/, '').trim()) : 'Três Lagoas';

  const prod = lines.find(l => /^(produto|conte[uú]do|item|descri[cç][aã]o|sku)\s*:?/i.test(l));
  if (prod) f.product = prod.replace(/^(produto|conte[uú]do|item|descri[cç][aã]o|sku)\s*:?/i, '').trim();

  const t = allText.toLowerCase();
  f.supplier = /shopee|spx/.test(t) ? 'Shopee' : /tiktok/.test(t) ? 'TikTok Shop' : /total express/.test(t) ? 'Total Express' : /amazon|amz/.test(t) ? 'Amazon' : /mercado ?livre|mercado envios/.test(t) ? 'Mercado Livre' : /j&t|jt express/.test(t) ? 'J&T Express' : /correios|sedex/.test(t) ? 'Correios' : /loggi/.test(t) ? 'Loggi' : /kwai/.test(t) ? 'Kwai Shop' : '';
  const vol = allText.match(/\bvol(?:ume)?s?\.?\s*:?\s*(\d+)\s*(?:\/|de)\s*(\d+)/i);
  if (vol) f.packages = Math.max(1, +vol[2]);
  f.confidence = hits >= 4 ? 'alta' : hits >= 2 ? 'media' : 'baixa';
  return f;
}

function titleCase(s: string) {
  const small = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);
  return s.toLowerCase().split(' ').map((w, i) => (i > 0 && small.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
}
