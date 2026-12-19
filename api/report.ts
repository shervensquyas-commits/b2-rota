import { json } from './_lib/llm.js';

// Recebe relatórios de rota (manuais e automáticos) e guarda-os na tabela route_reports do Supabase.
// Se a tabela ainda não existir, o relatório fica pelo menos nos logs da Vercel (linha "B2_REPORT").
export async function POST(req: Request) {
  let body: any;
  try { body = await req.json(); } catch { return json({ error: 'json inválido' }, 400); }
  const raw = JSON.stringify(body ?? {});
  if (raw.length > 60000) return json({ error: 'relatório grande demais' }, 413);
  const row = {
    kind: body.kind === 'manual' ? 'manual' : 'auto',
    app_version: String(body.v || '').slice(0, 40),
    device: String(body.device || '').slice(0, 40),
    n_stops: Number(body.n) || 0,
    app_km: num(body.appKm), app_min: num(body.appMin), ext_km: num(body.extKm), ext_min: num(body.extMin),
    problems: Array.isArray(body.problems) ? body.problems.slice(0, 8).map((x: any) => String(x).slice(0, 40)) : [],
    comment: String(body.comment || '').slice(0, 1000),
    payload: body,
  };
  console.log('B2_REPORT', JSON.stringify({ ...row, payload: undefined, size: raw.length }));
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return json({ ok: true, stored: 'log' });
  try {
    const r = await fetch(`${url}/rest/v1/route_reports`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'content-type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify(row),
    });
    if (!r.ok) { console.log('B2_REPORT_FULL', raw.slice(0, 20000)); return json({ ok: true, stored: 'log', db: r.status }); }
    return json({ ok: true, stored: 'db' });
  } catch {
    console.log('B2_REPORT_FULL', raw.slice(0, 20000));
    return json({ ok: true, stored: 'log' });
  }
}
const num = (v: any) => (Number.isFinite(+v) ? Math.round(+v * 100) / 100 : null);
