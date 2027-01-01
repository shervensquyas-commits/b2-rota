// Chamada ao modelo: Vercel AI Gateway (OIDC automático na Vercel ou AI_GATEWAY_API_KEY)
// ou, se existir, ANTHROPIC_API_KEY direto.
type Part = { type: 'text'; text: string } | { type: 'image'; mime: string; data: string };
export interface Msg { role: 'user' | 'assistant'; content: string | Part[] }

/** Limite do Google: por dia (não adianta esperar) ou por minuto (espera o que ele pedir). null = outro erro. */
export function limite(status: number, corpo: string): { dia: boolean; espera: number } | null {
  if (status !== 429) return null;
  const s = corpo.match(/"retryDelay"\s*:\s*"([\d.]+)s"/) || corpo.match(/retry in ([\d.]+)s/i);
  return { dia: /PerDay/i.test(corpo), espera: Math.min(60, Math.max(1, Math.ceil(s ? +s[1] : 15))) * 1000 };
}

/** A leitura está com fila: quem pediu espera e mostra o porquê, em vez de ficar preso sem saber. */
export class Fila extends Error { constructor(public espera: number, public dia: boolean) { super('fila'); } }
// Google Gemini (plano grátis do AI Studio): basta GEMINI_API_KEY nas variáveis da Vercel.
async function gemini(key: string, system: string, messages: Msg[], maxTokens: number, jsonOut = false, fast: boolean | 'lite' = false, fila = false): Promise<string> {
  // conversa (fast): o modelo mais leve primeiro, responde em 1–2 s; leitura de listas: o flash normal
  // os nomes "-latest" acompanham as versões novas do Google (os antigos foram desligados)
  const models = (fast
    ? ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.8-flash', 'gemini-flash-latest']
    : [process.env.GEMINI_MODEL, 'gemini-3.5-flash', 'gemini-flash-latest', 'gemini-3.8-flash', 'gemini-3.5-flash-lite']).filter(Boolean) as string[];
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: messages.map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: typeof m.content === 'string' ? [{ text: m.content }] : m.content.map(p => p.type === 'text'
        ? { text: p.text }
        : { inline_data: { mime_type: p.mime, data: p.data } }),
    })),
    generationConfig: { maxOutputTokens: Math.max(64, maxTokens), temperature: 0.1, ...(jsonOut ? { responseMimeType: 'application/json' } : {}) },
  };
  let last = '', soDia = true;
  // Muita gente a ler ao mesmo tempo passa do limite por minuto. Esperar um pouco gasta menos do que saltar para os modelos de reserva, que só têm 20 por dia.
  let folga = fast === true ? 6000 : 90000;
  for (const model of [...new Set(models)]) {
   // Gemini 3: pensar o mínimo (resposta rápida); se o modelo não aceitar a opção, repete sem ela
   const modos = [{ thinkingLevel: 'minimal' }, { thinkingLevel: 'low' }, undefined] as const;
   for (let i = 0; i < modos.length; i++) {
    const think = modos[i], withThinking = !!think;
    const b = { ...body, generationConfig: { ...body.generationConfig, thinkingConfig: think } };
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), fast === true ? 9000 : 120000);
    let r: Response;
    try {
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(b), signal: ctl.signal,
      });
    } catch (e: any) { clearTimeout(timer); soDia = false; last = `gemini ${model} timeout`; console.log('LLM', last); break; }
    clearTimeout(timer);
    if (r.ok) {
      const j: any = await r.json();
      return (j.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || '').join('');
    }
    const inteiro = await r.text(), errText = inteiro.slice(0, 300), lim = limite(r.status, inteiro);
    last = `gemini ${model} ${r.status} ` + errText;
    console.log('LLM', last);
    if (!lim?.dia) soDia = false;
    if (fila && lim && !lim.dia) throw new Fila(lim.espera, false);
    if (lim && !lim.dia && lim.espera <= folga) { folga -= lim.espera; await new Promise(f => setTimeout(f, lim.espera + Math.random() * 1500)); i--; continue; }
    if (withThinking && r.status === 400) continue; // este modelo não aceita a opção: repete sem ela
    break;
   }
   if (/ (200|401|403) /.test(last)) break;
  }
  if (soDia && last) throw new Fila(0, true);
  throw new Error(last);
}

export async function complete(system: string, messages: Msg[], maxTokens = 900, req?: Request, jsonOut = false, fast: boolean | 'lite' = false, fila = false): Promise<string> {
  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey) return gemini(geminiKey, system, messages, maxTokens, jsonOut, fast, fila);
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (anthropicKey) {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': anthropicKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5',
        max_tokens: maxTokens, system,
        messages: messages.map(m => ({
          role: m.role,
          content: typeof m.content === 'string' ? m.content : m.content.map(p => p.type === 'text'
            ? { type: 'text', text: p.text }
            : { type: 'image', source: { type: 'base64', media_type: p.mime, data: p.data } }),
        })),
      }),
    });
    if (!r.ok) throw new Error('anthropic ' + r.status + ' ' + (await r.text()).slice(0, 200));
    const j: any = await r.json();
    return (j.content || []).map((c: any) => c.text || '').join('');
  }
  const token = process.env.AI_GATEWAY_API_KEY || req?.headers.get('x-vercel-oidc-token') || process.env.VERCEL_OIDC_TOKEN;
  if (!token) throw new Error('no_ai_credentials');
  const r = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
    body: JSON.stringify({
      model: process.env.AI_MODEL || 'anthropic/claude-haiku-4.5',
      max_tokens: maxTokens,
      messages: [
        { role: 'system', content: system },
        ...messages.map(m => ({
          role: m.role,
          content: typeof m.content === 'string' ? m.content : m.content.map(p => p.type === 'text'
            ? { type: 'text', text: p.text }
            : { type: 'image_url', image_url: { url: `data:${p.mime};base64,${p.data}` } }),
        })),
      ],
    }),
  });
  if (!r.ok) throw new Error('gateway ' + r.status + ' ' + (await r.text()).slice(0, 200));
  const j: any = await r.json();
  return j.choices?.[0]?.message?.content || '';
}

export function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
}

/** Resposta para a pessoa esperar com aviso (null = foi outro erro). */
export const respFila = (e: any) => e instanceof Fila ? json({ error: 'fila', espera: Math.ceil(e.espera / 1000), dia: e.dia }, 429) : null;
