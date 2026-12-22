import { getSession } from './db';
import { supabase } from './sync';
import { notifPermission } from './notify';

// Liga este aparelho às notificações push, para os recados chegarem com o app fechado.
const DONE = 'b2-push';
const bytes = (s: string) => { const b = atob((s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
const b64 = (b: ArrayBuffer | null) => (b ? btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : '');
const device = () => (/android/i.test(navigator.userAgent) ? 'Android' : /iphone|ipad/i.test(navigator.userAgent) ? 'iPhone' : 'Computador');

export async function ensurePush() {
  try {
    const s = getSession();
    if (!supabase || s?.mode !== 'cloud' || notifPermission() !== 'granted' || !('PushManager' in window) || !navigator.onLine) return false;
    const reg = await navigator.serviceWorker?.getRegistration(); if (!reg?.active) return false;
    const { data: key } = await supabase.rpc('push_key'); if (!key) return false; // o administrador ainda não ativou
    let sub = await reg.pushManager.getSubscription();
    if (sub && b64(sub.options.applicationServerKey) !== key) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key as string) });
    const mark = `${s.userId}|${sub.endpoint}|${new Date().toISOString().slice(0, 10)}`;
    try { if (localStorage.getItem(DONE) === mark) return true; } catch { /* */ }
    const { error } = await supabase.rpc('push_subscribe', { p_endpoint: sub.endpoint, p_p256dh: b64(sub.getKey('p256dh')), p_auth: b64(sub.getKey('auth')), p_device: device() });
    if (error) return false; try { localStorage.setItem(DONE, mark); } catch { /* */ } return true;
  } catch { return false; }
}
/** Ao sair da conta, este aparelho deixa de receber os recados dela. */
export async function dropPush() {
  try {
    localStorage.removeItem(DONE); const reg = await navigator.serviceWorker?.getRegistration(); const sub = await reg?.pushManager?.getSubscription(); if (!sub) return;
    await supabase?.rpc('push_unsubscribe', { p_endpoint: sub.endpoint }); await sub.unsubscribe();
  } catch { /* */ }
}
