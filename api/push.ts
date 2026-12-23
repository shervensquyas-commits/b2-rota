import webpush from 'web-push';
import { SB_KEY, SB_URL } from './_lib/pub.js';
import { festaDe, localDay } from './_lib/festas.js';
import { json } from './_lib/llm.js';

// Envia um recado do administrador como notificação push. Tudo é feito com a sessão de quem chama:
// só um administrador consegue ler os destinos e a chave de envio (o banco confirma).
const SITE = 'https://b2-rota.vercel.app';
const HOSTS = [/(^|\.)googleapis\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/];
const okHost = (u: string) => { try { const x = new URL(u); return x.protocol === 'https:' && HOSTS.some(h => h.test(x.hostname)); } catch { return false; } };
const time = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Campo_Grande', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

async function sendAll(t: { pub: string; priv: string; subs: any[] }, payload: (s: any) => object) {
  const subs = t.subs.filter(s => okHost(s.endpoint)); const dead: string[] = []; const got = new Set<string>(); let sent = 0;
  await Promise.all(subs.map(async s => {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload(s)), { vapidDetails: { subject: SITE, publicKey: t.pub, privateKey: t.priv }, TTL: 43200, urgency: 'high', timeout: 8000 }); sent++; got.add(s.user); }
    catch (e: any) { if (e?.statusCode === 404 || e?.statusCode === 410) dead.push(s.endpoint); else console.log('PUSH_ERR', e?.statusCode, String(e?.body || e?.message || '').slice(0, 200)); }
  }));
  return { sent, devices: subs.length, people: got.size, dead };
}

export async function POST(req: Request) {
  const url = SB_URL, key = SB_KEY;
  const auth = req.headers.get('authorization') || '';
  if (!url || !key) return json({ error: 'servidor sem configuração' }, 500);
  const token = req.headers.get('x-b2-token'); // disparo automático do banco (festas)
  if (!token && !/^Bearer .{20,}/.test(auth)) return json({ error: 'sem sessão' }, 401);
  let body: any; try { body = await req.json(); } catch { return json({ error: 'json inválido' }, 400); }
  const rpc = async (fn: string, args: object) => {
    const r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: key, Authorization: token ? `Bearer ${key}` : auth, 'content-type': 'application/json' }, body: JSON.stringify(args) });
    const t = await r.text(); if (!r.ok) { let m = t; try { m = JSON.parse(t).message || t; } catch { /* */ } throw Object.assign(new Error(m), { status: r.status }); }
    return t ? JSON.parse(t) : null;
  };
  try {
    if (token) {
      if (!(await rpc('festa_init', { t: token }))) { const k = webpush.generateVAPIDKeys(); await rpc('festa_init', { t: token, p_public: k.publicKey, p_private: k.privateKey }); }
      const f = festaDe(localDay()); if (!f) return json({ ok: true, festa: null });
      const t = await rpc('festa_claim', { t: token, p_key: f.key });
      const r = await sendAll(t, s => ({ id: f.key, title: f.title(String(s.name || '').split(' ')[0]), body: f.body }));
      if (r.dead.length) await rpc('festa_drop', { t: token, p_endpoints: r.dead }).catch(() => {});
      return json({ ok: true, festa: f.key, sent: r.sent, devices: r.devices });
    }
    if (body.init) { // primeira vez: cria a chave de envio; ela vai direto para o banco e não é mostrada a ninguém
      if (await rpc('is_app_admin', {}) !== true) return json({ error: 'sem permissão' }, 403);
      if (await rpc('push_key', {})) return json({ ok: true });
      const k = webpush.generateVAPIDKeys(); await rpc('admin_init_push', { p_public: k.publicKey, p_private: k.privateKey });
      return json({ ok: true, created: true });
    }
    const id = Number(body.id); if (!Number.isInteger(id)) return json({ error: 'recado inválido' }, 400);
    const t = await rpc('admin_push_targets', { p_id: id }); if (!t?.priv) return json({ sent: 0, devices: 0 });
    const text = [t.starts ? `${time(t.starts)} até ${new Date(t.ends).toLocaleTimeString('pt-BR', { timeZone: 'America/Campo_Grande', hour: '2-digit', minute: '2-digit' })}.` : '', t.body].filter(Boolean).join(' ');
    const r = await sendAll(t, () => ({ id, title: t.title, body: text || 'Abra o app para ver.' }));
    if (r.dead.length) await rpc('admin_push_drop', { p_endpoints: r.dead }).catch(() => {});
    return json({ sent: r.sent, devices: r.devices, people: r.people });
  } catch (e: any) { return json({ error: /sem_permissao/.test(e?.message) ? 'sem permissão' : String(e?.message || e).slice(0, 200) }, e?.status === 401 ? 401 : /sem_permissao/.test(e?.message) ? 403 : 500); }
}
