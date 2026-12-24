import { db, getSession, type Settings, type Vehicle } from './db';
import { saveSettings, toast } from './store';
import { brl, shortDate } from './format';

// Atualiza sozinho o preço do combustível com o levantamento semanal da ANP (Três Lagoas).
export async function autoFuel(s: Settings, v: Vehicle | null, force = false) {
  if (!navigator.onLine || (s.fuelAuto === false && !force)) return null;
  const key = 'fuel-check:' + (getSession()?.teamId || 'local');
  const last = (await db.meta.get(key))?.value || 0;
  if (!force && Date.now() - last < 12 * 3600000) return null;
  try {
    const r = await fetch('/api/fuel', { headers: { Accept: 'application/json' } });
    const j = await r.json();
    await db.meta.put({ key, value: Date.now() });
    if (!j.ok) { if (force) toast('A ANP ainda não tem o preço desta semana. Fica o atual.', 'info'); return j; }
    const kind = v?.fuel === 'etanol' ? 'etanol' : v?.fuel === 'diesel' ? (j.prices.dieselS10 ? 'dieselS10' : 'diesel') : 'gasolina';
    const price = j.prices[kind]?.price;
    if (!price) return j;
    const ref = `ANP ${j.level === 'municipio' ? j.city : j.city}, ${j.from ? shortDate(j.from) : ''}–${j.to ? shortDate(j.to) : ''}`;
    if (Math.abs(price - s.fuelPrice) >= 0.01 || s.fuelRef !== ref) {
      await saveSettings(s, { fuelPrice: price, fuelRef: ref, fuelRegion: j.city }, !force);
      if (Math.abs(price - s.fuelPrice) >= 0.01) toast(`Preço do ${kind === 'etanol' ? 'etanol' : kind.startsWith('diesel') ? 'diesel' : 'gasolina'} atualizado: ${brl(price)}/L (${ref})`, 'info');
    }
    return j;
  } catch { return null; }
}
