// Localização do telemóvel (com permissão): usada no clima, no mapa e na navegação.
import { useEffect, useState } from 'react';
import { db, type LatLng } from './db';
import { reverse } from './geo';

export type Perm = 'granted' | 'denied' | 'prompt' | 'unsupported';
export async function geoPerm(): Promise<Perm> {
  if (!('geolocation' in navigator)) return 'unsupported';
  try { const r = await (navigator as any).permissions?.query({ name: 'geolocation' }); return (r?.state as Perm) || 'prompt'; } catch { return 'prompt'; }
}

export interface Here extends LatLng { city: string; at: number; source: 'gps' }
export async function lastHere(): Promise<Here | null> { return (await db.meta.get('here'))?.value ?? null; }

export function locateNow(timeout = 10000): Promise<Here | null> {
  return new Promise(resolve => {
    if (!('geolocation' in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(async p => {
      const pos = { lat: p.coords.latitude, lng: p.coords.longitude };
      const prev = await lastHere();
      let city = prev && Math.abs(prev.lat - pos.lat) < 0.05 && Math.abs(prev.lng - pos.lng) < 0.05 ? prev.city : '';
      if (!city && navigator.onLine) { const r = await reverse(pos).catch(() => null); city = r?.city || ''; }
      const here: Here = { ...pos, city, at: Date.now(), source: 'gps' };
      await db.meta.put({ key: 'here', value: here });
      window.dispatchEvent(new CustomEvent('b2-here', { detail: here }));
      resolve(here);
    }, () => resolve(null), { enableHighAccuracy: false, timeout, maximumAge: 10 * 60000 });
  });
}

// posição atual: GPS se a permissão já foi dada; senão a última conhecida; senão o padrão
export function useHere(fallback: LatLng) {
  const [here, setHere] = useState<Here | null>(null);
  const [perm, setPerm] = useState<Perm>('prompt');
  useEffect(() => {
    let alive = true;
    lastHere().then(h => { if (alive && h) setHere(h); });
    geoPerm().then(async p => {
      if (!alive) return; setPerm(p);
      if (p === 'granted') { const h = await locateNow(); if (alive && h) setHere(h); }
    });
    const on = (e: Event) => { setHere((e as CustomEvent).detail); setPerm('granted'); };
    window.addEventListener('b2-here', on);
    const i = setInterval(async () => { if ((await geoPerm()) === 'granted') locateNow(); }, 15 * 60000);
    return () => { alive = false; window.removeEventListener('b2-here', on); clearInterval(i); };
  }, []);
  return { pos: here || fallback, city: here?.city || '', gps: !!here, perm, setPerm };
}

const GOOD_M = 50;
/** Posição exata e recente (para montar a rota a partir daqui). Não usa posições velhas.
 *  A primeira leitura costuma ser grosseira: se passar de 50 m, espera por uma melhor até ao fim do tempo e devolve a mais precisa. */
export function fixNow(timeout = 9000, maxAge = 20000): Promise<(LatLng & { acc: number }) | null> {
  return new Promise(resolve => {
    if (!('geolocation' in navigator)) return resolve(null);
    let ended = false, watch: number | undefined, best: (LatLng & { acc: number }) | null = null; let timer: ReturnType<typeof setTimeout>;
    const end = (v: (LatLng & { acc: number }) | null) => { if (!ended) { ended = true; clearTimeout(timer); if (watch != null) navigator.geolocation.clearWatch(watch); resolve(v); } };
    timer = setTimeout(() => end(best), timeout + 1500);
    const read = (p: GeolocationPosition) => {
      const age = Date.now() - p.timestamp, {latitude: lat, longitude: lng, accuracy: acc} = p.coords;
      if (!Number.isFinite(age) || age < -1000 || age > maxAge || !Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180 || !Number.isFinite(acc) || acc < 0) return null;
      return { lat, lng, acc };
    };
    navigator.geolocation.getCurrentPosition(p => {
      best = read(p); if (!best || best.acc <= GOOD_M || !navigator.geolocation.watchPosition) return end(best);
      watch = navigator.geolocation.watchPosition(q => { const v = read(q); if (v && (!best || v.acc < best.acc)) best = v; if (best && best.acc <= GOOD_M) end(best); }, () => {}, { enableHighAccuracy: true, maximumAge: 0 });
      if (ended) navigator.geolocation.clearWatch(watch);
    }, () => end(null), { enableHighAccuracy: true, timeout, maximumAge: maxAge });
  });
}


