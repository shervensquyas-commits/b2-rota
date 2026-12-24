import { db, mine, type Plan } from './db';
import { remindersFor } from './calc';
import { addDays, today } from './format';
import { botSay } from './botSay';

export function notifSupported() { return 'Notification' in window; }
export function notifPermission(): NotificationPermission | 'unsupported' { return notifSupported() ? Notification.permission : 'unsupported'; }
export async function askNotif() {
  if (!notifSupported()) return 'unsupported';
  const r = await Notification.requestPermission();
  if (r === 'granted') void import('./push').then(m => m.ensurePush());
  return r;
}

export async function notify(title: string, body: string, tag?: string) {
  botSay({ key: tag, title, text: body, act: /^rain/.test(tag || '') ? 'susto' : tag === 'brief' ? 'aceno' : 'aponta' });
  if (notifPermission() !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, { body, tag, icon: '/icons/icon-192.png', badge: '/icons/favicon-64.png' });
    else new Notification(title, { body, tag, icon: '/icons/icon-192.png' });
  } catch { /* alguns navegadores não deixam */ }
}

// Verifica os lembretes dos planos de hoje e amanhã enquanto o app está aberto
// (ou em segundo plano, quando o sistema deixa). Cada lembrete toca uma vez.
export function startReminderLoop() {
  const tick = async () => {
    const plans = (await db.recs.where('[kind+date]').between(['plan', today()], ['plan', addDays(today(), 1)], true, true).toArray()).filter(p => !p.deleted && mine(p)) as Plan[];
    const now = Date.now();
    for (const p of plans) {
      const rs = remindersFor(p.date, p.startTime, (p as any).minutes || p.count * 7, (p as any).trips || 1);
      for (const r of rs) {
        const key = `rem:${p.id}:${r.key}:${p.startTime}`;
        const t = r.at.getTime();
        if (t <= now && now - t < 15 * 60000 && !(await db.meta.get(key))) {
          await db.meta.put({ key, value: now });
          await notify(r.title, r.body, key);
        }
      }
    }
  };
  void tick();
  const id = window.setInterval(() => void tick(), 30000);
  return () => window.clearInterval(id);
}

/** Está a chegar a uma entrega: som curto, vibração e notificação (o cartão no ecrã é do LiveRoute). */
export async function alertNear(title: string, body: string, tag: string) {
  try { navigator.vibrate?.([220, 90, 220]); } catch { /* */ }
  try {
    const AC = window.AudioContext || (window as any).webkitAudioContext; const ac = new AC(); await ac.resume();
    [[880, 0], [1175, 0.16]].forEach(([f, t]) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; o.connect(g); g.connect(ac.destination); g.gain.setValueAtTime(0.0001, ac.currentTime + t); g.gain.exponentialRampToValueAtTime(0.35, ac.currentTime + t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + t + 0.3); o.start(ac.currentTime + t); o.stop(ac.currentTime + t + 0.32); });
    setTimeout(() => void ac.close(), 900);
  } catch { /* */ }
  if (notifPermission() !== 'granted') return;
  try { const reg = await navigator.serviceWorker?.getRegistration(); await reg?.showNotification(title, { body, tag, icon: '/icons/icon-192.png', badge: '/icons/favicon-64.png' }); } catch { /* */ }
}
