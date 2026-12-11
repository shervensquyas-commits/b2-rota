import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { describe, deliveryDay, getWeather, type Weather } from '../lib/weather';
import { TRES_LAGOAS } from '../lib/cars';
import type { Data } from '../lib/store';
import { getSession } from '../lib/db';
import { brl, today, weekday, monthName, greeting, dayLabel } from '../lib/format';
import { nextPayment } from '../lib/forecast';
import { notify } from '../lib/notify';
import { speak } from '../lib/nav';
import { db } from '../lib/db';
import { useHere } from '../lib/device';

export function briefText(data: Data, w: Weather | null) {
  const me = getSession()?.name || '';
  const d = new Date();
  const pend = data.deliveries.filter(x => x.date === today() && x.status === 'pendente').length;
  const pay = nextPayment(data);
  const v = w ? deliveryDay(w) : null;
  return [
    `${greeting()}, ${me}!`,
    `Hoje é ${weekday(today())}, ${d.getDate()} de ${monthName(today())}.`,
    w ? `Estão ${Math.round(w.now.temp)} graus, ${describe(w.now.code, w.now.isDay)[0].toLowerCase()}.` : '',
    v ? `${v.title.replace('!', '.')} ${v.text.replace(/[🚗]/gu, '')}` : '',
    pend ? `Têm ${pend} entregas na lista de hoje.` : 'Ainda não há entregas na lista de hoje.',
    pay.amount > 0 ? `O próximo pagamento é ${dayLabel(pay.date).toLowerCase()}, de ${brl(pay.amount).replace('R$', '')} reais.` : '',
  ].filter(Boolean).join(' ');
}

export function HeroInfo({ data }: { data: Data }) {
  const [now, setNow] = useState(new Date());
  const [w, setW] = useState<Weather | null>(null);
  const [failed, setFailed] = useState(false);
  const here = useHere(data.settings.base || TRES_LAGOAS);
  const place = here.pos;
  useEffect(() => { const i = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(i); }, []);
  useEffect(() => {
    let alive = true;
    const load = () => getWeather(place).then(x => { if (!alive) return; if (x) { setW(x); setFailed(false); } else setFailed(true); });
    load(); const i = setInterval(load, 15 * 60000);
    window.addEventListener('online', load);
    return () => { alive = false; clearInterval(i); window.removeEventListener('online', load); };
  }, [place.lat.toFixed(2), place.lng.toFixed(2)]);

  // resumo do dia (1×/dia a partir das 6h) e alerta de chuva
  useEffect(() => {
    if (!w) return;
    (async () => {
      const v = deliveryDay(w);
      const k = 'brief:' + today();
      const h = new Date().getHours();
      let briefed = false;
      if (h >= 6 && h < 20 && !(await db.meta.get(k))) {
        briefed = true;
        await db.meta.put({ key: k, value: Date.now() });
        await notify(v.title, v.text, 'brief');
        if (voiceOn()) speak(briefText(data, w));
      }
      if (v.rainAt && !briefed && h >= 6 && h < 21) {
        const rk = 'rain:' + today() + ':' + v.rainAt;
        if (!(await db.meta.get(rk))) { await db.meta.put({ key: rk, value: Date.now() }); await notify('🌧️ Vem chuva', v.text, 'rain'); }
      }
    })();
  }, [w?.at]);

  const v = w ? deliveryDay(w) : null;
  const [desc, icon] = w ? describe(w.now.code, w.now.isDay) : ['', ''];
  const hh = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const ss = String(now.getSeconds()).padStart(2, '0');
  const wd = weekday(today());
  const dateTxt = `${wd[0].toUpperCase() + wd.slice(1)}, ${now.getDate()} de ${monthName(today())}`;

  return (
    <div className="heroinfo">
      <div className="clock" aria-label={`São ${hh}`}>
        <b className="num">{hh}<small>{ss}</small></b>
        <span>{dateTxt}</span>
      </div>
      <div className="wx">
        {w ? (
          <>
            <span className="wx-ic" aria-hidden="true">{icon}</span>
            <div style={{ minWidth: 0 }}>
              <b className="num">{Math.round(w.now.temp)}°C</b>
              <span>{desc} · {Math.round(w.today.min)}°/{Math.round(w.today.max)}°{w.today.popMax ? ` · chuva ${w.today.popMax}%` : ''}</span>
              <span className="wx-place">📍 {here.gps ? (here.city || 'Aqui') : (data.settings.base ? 'Base' : 'Três Lagoas')}{!here.gps ? ' (sem GPS)' : ''}</span>
            </div>
          </>
        ) : <span className="small" style={{ color: '#d9ccff' }}>{failed ? 'Clima sem ligação' : 'A carregar o clima…'}</span>}
      </div>
      {v && (
        <div className={'wx-verdict ' + v.tone}>
          <span>{v.tone === 'good' ? '👍' : v.tone === 'warn' ? '⚠️' : '⛈️'} <b>{v.title}</b> {v.text}</span>
          <button className="wx-speak" aria-label="Ouvir o resumo do dia" onClick={() => { setVoice(true); speak(briefText(data, w)); }}><Icon name="bell" size={16} /> Ouvir</button>
        </div>
      )}
    </div>
  );
}

function voiceOn() { try { return localStorage.getItem('b2-voz') !== '0'; } catch { return true; } }
function setVoice(v: boolean) { try { localStorage.setItem('b2-voz', v ? '1' : '0'); } catch { /* */ } }
