import { complete, json, type Msg } from './_lib/llm.js';
import { achaId, KB_PROMPT } from '../src/lib/kb.js';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const history: Msg[] = (Array.isArray(body.messages) ? body.messages : [])
      .slice(-10)
      .filter((m: any) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .map((m: any) => ({ role: m.role, content: m.content.slice(0, 2000) }));
    if (!history.length || history[history.length - 1].role !== 'user') return json({ error: 'sem pergunta' }, 400);
    const ctx = typeof body.context === 'string' ? body.context.slice(0, 2000) : '';
    const text = await complete(KB_PROMPT + (ctx ? `\n\nNúmeros atuais da pessoa (use se ajudar):\n${ctx}` : ''), history, 400, req, false, true);
    const k = body.v === 2 ? null : achaId(text); // versão antiga do app não conhece os códigos
    return json({ text: k ? k.a : text.trim() });
  } catch (e: any) {
    const msg = String(e?.message || e);
    console.log('ASSISTANT_ERR', msg.slice(0, 300));
    return json({ error: msg.includes('no_ai_credentials') ? 'IA não configurada' : 'falha' }, msg.includes('no_ai_credentials') ? 503 : 500);
  }
}

// verificação rápida de saúde da IA (usada no diagnóstico do app)
export async function GET(req: Request) {
  // diagnóstico: que modelos a chave do Gemini pode usar (só nomes)
  if (new URL(req.url).searchParams.has('modelos') && process.env.GEMINI_API_KEY) {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY } });
    const j: any = await r.json();
    return json({ models: (j.models || []).filter((m: any) => (m.supportedGenerationMethods || []).includes('generateContent')).map((m: any) => m.name.replace('models/', '')) });
  }
  try {
    const t = await complete('Responda apenas: ok', [{ role: 'user', content: 'ping' }], 5, req, false, true);
    return json({ ai: true, reply: t.slice(0, 20) });
  } catch (e: any) {
    return json({ ai: false, error: String(e?.message || e).slice(0, 160) }, 200);
  }
}
