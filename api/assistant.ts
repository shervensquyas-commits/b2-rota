import { complete, json, type Msg } from './_lib/llm';
import { KB_PROMPT } from '../src/lib/kb';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const history: Msg[] = (Array.isArray(body.messages) ? body.messages : [])
      .slice(-10)
      .filter((m: any) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .map((m: any) => ({ role: m.role, content: m.content.slice(0, 2000) }));
    if (!history.length || history[history.length - 1].role !== 'user') return json({ error: 'sem pergunta' }, 400);
    const ctx = typeof body.context === 'string' ? body.context.slice(0, 2000) : '';
    const text = await complete(KB_PROMPT + (ctx ? `\n\nNúmeros atuais delas (use se ajudar):\n${ctx}` : ''), history, 500);
    return json({ text: text.trim() });
  } catch (e: any) {
    const msg = String(e?.message || e);
    return json({ error: msg.includes('no_ai_credentials') ? 'IA não configurada' : 'falha' }, msg.includes('no_ai_credentials') ? 503 : 500);
  }
}
