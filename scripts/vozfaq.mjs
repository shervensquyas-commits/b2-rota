import { mkdir, readFile, writeFile } from 'node:fs/promises'; import { mp3, pcm } from './voz.mjs';
const src = await readFile('src/lib/kb.ts', 'utf8'), L = [...src.matchAll(/id: '(\w+)'.*?fala: '([^']+)'/g)].map(m => [m[1], m[2]]);
L.push(['escrevi', 'Deixei a resposta escrita aqui pra você, ó.'], ['naosei', 'Isso eu ainda não sei. Mas pode perguntar de outro jeito.']);
const E = 'Brazilian Portuguese from Brazil, relaxed São Paulo countryside accent. Talking casually to a close friend, smiling, soft and low-key, natural rhythm with connected words. Not an announcer, not an assistant.';
const out = {}, N = 4; await mkdir('public/media/voz', { recursive: true });
for (let i = 0; i < L.length; i += N) {
  const b = L.slice(i, i + N);
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-tts-preview:generateContent', { method: 'POST', signal: AbortSignal.timeout(120000), headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY || '' }, body: JSON.stringify({ contents: [{ parts: [{ text: E + '\nRead each line below, with a two second silence between lines:\n\n' + b.map(x => x[1]).join('\n\n[long pause]\n\n') }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Sulafat' } } } } }) });
    if (!r.ok) { console.log('FAQ', i, r.status, (await r.text()).slice(0, 220)); continue; }
    const p = (await r.json()).candidates?.[0]?.content?.parts?.find(x => x.inlineData)?.inlineData; if (!p) { console.log('FAQ', i, 'sem áudio'); continue; }
    const raw = Buffer.from(p.data, 'base64'); let q, sr; if (raw.toString('latin1', 0, 4) === 'RIFF') ({ q, sr } = pcm(raw)); else { sr = +(/rate=(\d+)/.exec(p.mimeType)?.[1] || 24000); q = new Int16Array(raw.length >> 1); for (let k = 0; k < q.length; k++) q[k] = raw.readInt16LE(k * 2); }
    out[i] = { ids: b.map(x => x[0]), mp3: mp3(q, sr).toString('base64') }; console.log('FAQ', i, b.map(x => x[0]).join(), (q.length / sr).toFixed(1) + 's');
  } catch (e) { console.log('FAQ', i, String(e)); }
}
await writeFile('public/media/voz/faq.json', JSON.stringify(out));
