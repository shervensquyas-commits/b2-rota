// Clima em tempo real (Open-Meteo: grátis e sem chave) + "é um bom dia para entregas?"
import { db, type LatLng } from './db';

export interface Weather {
  at: number;
  now: { temp: number; feels: number; code: number; wind: number; rain: number; isDay: boolean };
  hours: { t: string; temp: number; pop: number; code: number }[];
  today: { max: number; min: number; popMax: number; uv: number; sunset: string };
}

const DESC: Record<number, [string, string]> = {
  0: ['Céu limpo', '☀️'], 1: ['Quase limpo', '🌤️'], 2: ['Parcialmente nublado', '⛅'], 3: ['Nublado', '☁️'],
  45: ['Nevoeiro', '🌫️'], 48: ['Nevoeiro', '🌫️'], 51: ['Garoa fraca', '🌦️'], 53: ['Garoa', '🌦️'], 55: ['Garoa forte', '🌧️'],
  61: ['Chuva fraca', '🌦️'], 63: ['Chuva', '🌧️'], 65: ['Chuva forte', '🌧️'], 66: ['Chuva gelada', '🌧️'], 67: ['Chuva gelada', '🌧️'],
  80: ['Aguaceiros', '🌦️'], 81: ['Aguaceiros', '🌧️'], 82: ['Aguaceiros fortes', '⛈️'], 95: ['Trovoada', '⛈️'], 96: ['Trovoada com granizo', '⛈️'], 99: ['Trovoada com granizo', '⛈️'],
};
export const describe = (code: number, isDay = true): [string, string] => {
  const d = DESC[code] || ['—', '🌡️'];
  if (!isDay && code <= 1) return [d[0], '🌙'];
  return d;
};

export async function getWeather(p: LatLng, force = false): Promise<Weather | null> {
  const key = 'weather';
  const cached = (await db.meta.get(key))?.value as Weather | undefined;
  const near = cached && (cached as any).lat != null && Math.abs((cached as any).lat - p.lat) < 0.05 && Math.abs((cached as any).lng - p.lng) < 0.05;
  if (cached && near && !force && Date.now() - cached.at < 15 * 60000) return cached;
  if (!navigator.onLine) return cached || null;
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${p.lat.toFixed(3)}&longitude=${p.lng.toFixed(3)}`
      + '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,precipitation,is_day'
      + '&hourly=temperature_2m,precipitation_probability,weather_code&forecast_hours=12'
      + '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,sunset&forecast_days=1&timezone=auto';
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
    const j = await (await fetch(u, { signal: ctl.signal })).json();
    clearTimeout(t);
    const w: Weather = {
      at: Date.now(), ...({ lat: p.lat, lng: p.lng } as any),
      now: { temp: j.current.temperature_2m, feels: j.current.apparent_temperature, code: j.current.weather_code, wind: j.current.wind_speed_10m, rain: j.current.precipitation, isDay: !!j.current.is_day },
      hours: j.hourly.time.map((tt: string, i: number) => ({ t: tt, temp: j.hourly.temperature_2m[i], pop: j.hourly.precipitation_probability?.[i] ?? 0, code: j.hourly.weather_code[i] })),
      today: { max: j.daily.temperature_2m_max[0], min: j.daily.temperature_2m_min[0], popMax: j.daily.precipitation_probability_max?.[0] ?? 0, uv: j.daily.uv_index_max?.[0] ?? 0, sunset: j.daily.sunset?.[0] || '' },
    };
    await db.meta.put({ key, value: w });
    return w;
  } catch { return cached || null; }
}

export interface DayVerdict { tone: 'good' | 'warn' | 'bad'; title: string; text: string; rainAt?: string }
export function deliveryDay(w: Weather): DayVerdict {
  const next = w.hours.slice(0, 8);
  const storm = next.find(h => h.code >= 95);
  const rain = next.find(h => h.pop >= 60);
  const hh = (t: string) => t.slice(11, 16);
  if (storm) return { tone: 'bad', title: 'Atenção: trovoada', text: `Previsão de trovoada por volta das ${hh(storm.t)}. Evitem rodar nessa hora e protejam os pacotes.`, rainAt: hh(storm.t) };
  if (w.now.rain > 0.5 || (w.now.code >= 61 && w.now.code <= 82)) return { tone: 'warn', title: 'Está a chover', text: 'Conduzam com calma, sacos plásticos nos pacotes e atenção às poças.' };
  if (rain) return { tone: 'warn', title: 'Chuva mais tarde', text: `${rain.pop}% de chance de chuva por volta das ${hh(rain.t)}. Dá para adiantar as entregas antes.`, rainAt: hh(rain.t) };
  if (w.today.max >= 36) return { tone: 'warn', title: 'Calor forte', text: `Máxima de ${Math.round(w.today.max)}°C. Água no carro, protetor solar e pausas na sombra.` };
  if (w.now.wind >= 45) return { tone: 'warn', title: 'Vento forte', text: 'Cuidado ao abrir portas e com pacotes leves.' };
  return { tone: 'good', title: 'Bom tempo para entregas!', text: `${describe(w.now.code, w.now.isDay)[0]}, ${Math.round(w.now.temp)}°C e sem chuva prevista. Bora rodar! 🚗` };
}
