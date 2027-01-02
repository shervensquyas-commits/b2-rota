// Gera as falas do B2-Bot com a voz natural do Gemini (plano grátis) na hora de publicar. Só texto fixo: nada de cliente nem de entrega.
// As gravações aprovadas ficam no projeto (public/media/voz): com elas, este script não faz nada. Sem elas, gera e confere. Se falhar, o app fica sem som, nunca com voz robótica.
import { createHash } from 'node:crypto'; import { cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url'; import { Mp3Encoder } from '@breezystack/lamejs';
export const FALAS = {
  entregue: 'Boa! Posso marcar que entregou?', amanha: 'Tranquilo. Deixo essa pra amanhã?', devolver: 'Tá bom. Separo pra devolver?', dica: 'Anotei aqui, ó. É isso mesmo?',
  avisar: 'A mensagem tá pronta. Quer que eu abra?', ordem: 'Deixa comigo. Mudo a ordem assim?', abrir: 'Claro! Abro pra você?', feito: 'Prontinho.', feito2: 'Feito! Bora pra próxima.',
  repete: 'Ih, não peguei essa. Fala de novo pra mim?', qual: 'Achei mais de uma aqui. Qual é o número da casa?', proxima: 'Olha, a próxima é essa aqui.', numeros: 'Seu dia até agora tá assim, ó.', cancela: 'Tudo bem, não mexi em nada.',
};
export const VOZES = [['suave', 'Suave', 'Achernar'], ['calorosa', 'Calorosa', 'Sulafat']];
const ESTILO = 'Brazilian Portuguese from Brazil, relaxed São Paulo countryside accent. Talking casually to a close friend over the phone, smiling, soft and low-key, natural rhythm with connected words. Not an announcer, not an assistant.';
const PASTA = 'public/media/voz', GUARDA = 'node_modules/.cache/b2-voz', ids = Object.keys(FALAS), BLOCOS = [ids.slice(0, 5), ids.slice(5, 10), ids.slice(10)];
const hash = v => createHash('sha1').update(JSON.stringify([FALAS, v, ESTILO, 4])).digest('hex').slice(0, 10), existe = p => stat(p).then(() => true, () => false);

/** PCM do WAV (16 bits, mono), procurando os blocos em vez de supor 44 bytes. */
export function pcm(b) { let o = 12, sr = 24000; while (o + 8 <= b.length) { const t = b.toString('latin1', o, o + 4), n = b.readUInt32LE(o + 4); if (t === 'fmt ') sr = b.readUInt32LE(o + 12); if (t === 'data') { const fim = Math.min(b.length, o + 8 + n), q = new Int16Array((fim - o - 8) >> 1); for (let i = 0; i < q.length; i++) q[i] = b.readInt16LE(o + 8 + i * 2); return { q, sr }; } o += 8 + n + (n & 1); } throw new Error('sem áudio'); }
/** Corta nas n-1 pausas mais longas. Se não der para ter certeza de onde cortar, devolve null. */
export function corta(q, sr, n) {
  const j = Math.round(sr * .02), L = Math.floor(q.length / j), som = []; for (let i = 0; i < L; i++) { let s = 0; for (let k = 0; k < j; k++) s += q[i * j + k] ** 2; som.push(Math.sqrt(s / j) > 200); }
  const a = som.indexOf(true), z = som.lastIndexOf(true); if (a < 0) return null;
  const p = []; for (let i = a; i <= z; i++) if (!som[i]) { const c = i; while (!som[i]) i++; p.push([c, i]); }
  p.sort((x, y) => y[1] - y[0] - (x[1] - x[0])); const d = k => p[k] ? p[k][1] - p[k][0] : 0;
  if (p.length < n - 1 || d(n - 2) * .02 < .45 || d(n - 2) < d(n - 1) * 1.25) return null;
  const c = p.slice(0, n - 1).sort((x, y) => x[0] - y[0]), ini = [a, ...c.map(x => x[1])], fim = [...c.map(x => x[0]), z + 1];
  const t = ini.map((x, i) => q.slice(Math.max(0, x - 3) * j, Math.min(L, fim[i] + 6) * j)); return t.every(x => x.length > sr * .35 && x.length < sr * 6) ? t : null;
}
/** Cada fala tem de durar o que o texto pede; um corte no lugar errado deixa uma curta demais e a vizinha longa demais. */
export function duraCerto(segs, textos) { const r = segs.map((s, i) => (s - .25) / (textos[i].length + 4)), m = [...r].sort((a, b) => a - b)[r.length >> 1]; return r.every(x => x > m * .55 && x < m * 1.7); }
export function mp3(q, sr) { let m = 1; for (const x of q) m = Math.max(m, Math.abs(x)); const g = Math.min(4, 26000 / m), r = Math.round(sr * .015), f = q.map((x, i) => x * g * Math.min(1, i / r, (q.length - i) / r)), e = new Mp3Encoder(1, sr, 48), o = []; for (let i = 0; i < f.length; i += 1152) o.push(Buffer.from(e.encodeBuffer(f.subarray(i, i + 1152)))); o.push(Buffer.from(e.flush())); return Buffer.concat(o); }

async function pede(key, voz, modelo, bloco) {
  const text = bloco.map(i => FALAS[i]).join('\n\n<long pause>\n\n');
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', { method: 'POST', signal: AbortSignal.timeout(90000), headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ model: modelo, input: [{ type: 'user_input', content: [{ type: 'text', text, annotations: [{ type: 'speech_metadata', style: ESTILO }] }] }], response_format: { type: 'audio' }, generation_config: { speech_config: [{ voice: voz }] } }) });
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 220)}`);
  const d = (await r.json()).steps?.flatMap(s => s.content || []).filter(c => c.data).map(c => Buffer.from(c.data, 'base64')); if (!d?.length) throw new Error('resposta sem áudio'); return pcm(d[0]);
}
async function main() {
  if (await existe(`${PASTA}/lista.json`) && JSON.parse(await readFile(`${PASTA}/lista.json`, 'utf8')).some(x => x.fixa)) return console.log('VOZ do projeto');
  await rm(PASTA, { recursive: true, force: true }); await mkdir(PASTA, { recursive: true }); const key = process.env.GEMINI_API_KEY, lista = [];
  for (const [id, nome, voz] of VOZES) {
    const h = hash(voz), g = `${GUARDA}/${h}`;
    if (!await existe(`${g}/ok`) && key) for (const modelo of ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts']) {
      try { const t = []; let sr = 24000, mau = '';
        for (const b of BLOCOS) { const r = await pede(key, voz, modelo, b), c = corta(r.q, r.sr, b.length); sr = r.sr; if (!c) { mau = `corte incerto em ${b[0]}…`; break; } t.push(...c); }
        if (!mau && !duraCerto(t.map(x => x.length / sr), ids.map(i => FALAS[i]))) mau = 'duração estranha: ' + t.map((x, i) => `${ids[i]} ${(x.length / sr).toFixed(1)}`).join(', ');
        if (mau) { console.log('VOZ', id, modelo, mau); continue; }
        await mkdir(g, { recursive: true }); for (let i = 0; i < ids.length; i++) await writeFile(`${g}/${ids[i]}.mp3`, mp3(t[i], sr)); await writeFile(`${g}/ok`, modelo); console.log('VOZ', id, modelo, t.map((x, i) => `${ids[i]} ${(x.length / sr).toFixed(1)}s`).join(', ')); break;
      } catch (e) { console.log('VOZ', id, modelo, String(e.message || e)); }
    }
    if (await existe(`${g}/ok`)) { await cp(g, `${PASTA}/${id}`, { recursive: true }); await rm(`${PASTA}/${id}/ok`); lista.push({ id, nome, v: h });
      await writeFile(`${PASTA}/${id}.json`, JSON.stringify(Object.fromEntries(await Promise.all(ids.map(async i => [i, (await readFile(`${PASTA}/${id}/${i}.mp3`)).toString('base64')]))))); }
  }
  await writeFile(`${PASTA}/lista.json`, JSON.stringify(lista)); console.log('VOZ prontas:', lista.map(x => x.id).join(', ') || 'nenhuma');
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main().catch(e => console.log('VOZ falhou, o app segue sem som:', String(e)));
