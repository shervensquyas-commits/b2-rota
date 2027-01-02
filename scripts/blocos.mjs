import { mkdir, writeFile } from 'node:fs/promises'; import { mp3, pcm } from './voz.mjs';
const E = 'Brazilian Portuguese from Brazil, relaxed São Paulo countryside accent. Talking casually to a close friend who is driving, smiling, soft and low-key, natural rhythm with connected words. Not an announcer, not an assistant, not a GPS.';
export const B = {
  dist: ['Daqui a cem metros,', 'Daqui a cento e cinquenta metros,', 'Daqui a duzentos metros,', 'Depois,'],
  vira: ['vire à esquerda.', 'vire à direita.', 'faça o retorno.', 'siga em frente.'],
  leve: ['vire de leve à esquerda.', 'vire de leve à direita.', 'mantenha-se à esquerda.', 'mantenha-se à direita.'],
  fim: ['no fim da rua, vire à esquerda.', 'no fim da rua, vire à direita.', 'saia da rotatória.', 'entre na outra rua.'],
  rot: ['na rotatória, pegue a primeira saída.', 'na rotatória, pegue a segunda saída.', 'na rotatória, pegue a terceira saída.', 'na rotatória, pegue a quarta saída.'],
  ev1: ['Bora! Siga a rota no mapa.', 'Achei outro caminho.', 'Chegamos! Quando entregar, é só marcar.', 'É por aqui. Agora confira o número da casa.'],
  ev2: ['Sem internet agora. Vou pela rota guardada.', 'Hora de abastecer.', 'Hora de parar pra comer.', 'Hora da sua parada.'],
};
const out = {}; await mkdir('public/media/voz', { recursive: true });
for (const [k, l] of Object.entries(B)) for (const model of ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts']) {
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', { method: 'POST', signal: AbortSignal.timeout(90000), headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY || '' }, body: JSON.stringify({ model, input: [{ type: 'user_input', content: [{ type: 'text', text: l.join('\n\n<long pause>\n\n'), annotations: [{ type: 'speech_metadata', style: E }] }] }], response_format: { type: 'audio' }, generation_config: { speech_config: [{ voice: 'Sulafat' }] } }) });
    if (!r.ok) { console.log('BLOCO', k, model, r.status, (await r.text()).slice(0, 200)); continue; }
    const d = (await r.json()).steps.flatMap(s => s.content || []).find(c => c.data), { q, sr } = pcm(Buffer.from(d.data, 'base64')); out[k] = { model, mp3: mp3(q, sr).toString('base64') }; console.log('BLOCO', k, model, (q.length / sr).toFixed(1) + 's'); break;
  } catch (e) { console.log('BLOCO', k, model, String(e)); }
}
await writeFile('public/media/voz/blocos.json', JSON.stringify(out));
