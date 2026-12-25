import { useSyncExternalStore } from 'react';
import { addDays, today } from './format';
import { easter } from './pay';

// Festas do ano: cada uma muda o mascote, as cores, a animação do Início e a comemoração da entrega.
export type Fall = 'neve' | 'fogos' | 'confete' | 'petalas' | 'coracoes' | 'brasas' | 'morcegos' | 'baloes';
export type Garland = 'luzes' | 'bandeirinhas' | 'lanternas' | 'coracoes' | 'ovos' | 'aboboras' | 'flores' | 'estrelas' | 'trevos';
export interface Season {
  id: string; name: string; hi: string; wish: string; img: string; fall: Fall; gar: Garland;
  c: [string, string, string]; // fundo escuro, fundo claro, brilho
  tint: string[]; fx: string[]; day: string; from: string; to: string;
}
type Def = Omit<Season, 'day' | 'from' | 'to'>;
const D: Record<string, Def> = {
  natal: { id: 'natal', name: 'Natal', hi: 'Feliz Natal', wish: 'Que cada entrega leve um pouco de alegria. 🎁', img: 'natal', fall: 'neve', gar: 'luzes', c: ['#3b0a2a', '#a3122f', '#ff5a5a'], tint: ['#ff4d4d', '#ffd23f', '#3ddc84', '#4dc3ff'], fx: ['🎁', '🎄', '⭐', '💵'] },
  anonovo: { id: 'anonovo', name: 'Ano Novo', hi: 'Feliz Ano Novo', wish: 'Um ano de caminhos abertos e bons ganhos. ✨', img: 'anonovo', fall: 'fogos', gar: 'estrelas', c: ['#0b0a2c', '#3a1a80', '#ffc53d'], tint: ['#ffd23f', '#ffffff', '#ff8ad8', '#8be9ff'], fx: ['🎆', '🥂', '✨', '💰'] },
  chines: { id: 'chines', name: 'Ano Novo Chinês', hi: 'Feliz Ano Novo Lunar', wish: 'Sorte e prosperidade no caminho. 🧧', img: 'chines', fall: 'brasas', gar: 'lanternas', c: ['#45060c', '#b0151c', '#ffb02e'], tint: ['#ff3b30', '#ffc02e'], fx: ['🧧', '🏮', '🐉', '🪙'] },
  carnaval: { id: 'carnaval', name: 'Carnaval', hi: 'Bom Carnaval', wish: 'Alegria na rua e cuidado no trânsito. 🎭', img: 'carnaval', fall: 'confete', gar: 'bandeirinhas', c: ['#3d0a78', '#c21a86', '#ffd400'], tint: ['#ff2d95', '#ffd400', '#22c55e', '#06b6d4', '#ff8a00'], fx: ['🎭', '🎉', '🥁', '💸'] },
  mulher: { id: 'mulher', name: 'Dia da Mulher', hi: 'Feliz Dia da Mulher', wish: 'Força, respeito e reconhecimento, hoje e sempre. 💜', img: 'flores', fall: 'petalas', gar: 'flores', c: ['#4a1580', '#b03a9b', '#ffb3dc'], tint: ['#ff8fc7', '#ffffff', '#c99bff', '#ffd23f'], fx: ['🌸', '💜', '🌷', '💵'] },
  patrick: { id: 'patrick', name: 'St. Patrick’s Day', hi: 'Feliz St. Patrick’s Day', wish: 'O dia da sorte irlandesa: que ela pegue carona. 🍀', img: 'patrick', fall: 'petalas', gar: 'trevos', c: ['#04351d', '#0f7a3d', '#b6ef2b'], tint: ['#4ade80', '#b6ef2b', '#16a34a'], fx: ['🍀', '🌈', '🪙', '💰'] },
  pascoa: { id: 'pascoa', name: 'Páscoa', hi: 'Feliz Páscoa', wish: 'Um recomeço doce para todos. 🐣', img: 'pascoa', fall: 'petalas', gar: 'ovos', c: ['#5b2bb0', '#b8529f', '#ffd9ec'], tint: ['#ff9ec4', '#ffe27a', '#9be7c4', '#a9c8ff'], fx: ['🐰', '🥚', '🍫', '💵'] },
  maes: { id: 'maes', name: 'Dia das Mães', hi: 'Feliz Dia das Mães', wish: 'Para quem cuida de tudo e ainda faz a rota. 💐', img: 'flores', fall: 'petalas', gar: 'flores', c: ['#5a1a6e', '#c53d7f', '#ffc2dc'], tint: ['#ff8fc7', '#ffffff', '#ffb35c', '#c99bff'], fx: ['💐', '🌷', '💖', '💵'] },
  namorados: { id: 'namorados', name: 'Dia dos Namorados', hi: 'Feliz Dia dos Namorados', wish: 'Hoje tem muito carinho dentro dos pacotes. 💌', img: 'namorados', fall: 'coracoes', gar: 'coracoes', c: ['#4a0a3d', '#c4164f', '#ff8fb0'], tint: ['#ff3d6e', '#ff9ab5', '#ffffff'], fx: ['💘', '💌', '🌹', '💵'] },
  treslagoas: { id: 'treslagoas', name: 'Aniversário de Três Lagoas', hi: 'Parabéns, Três Lagoas', wish: 'A cidade que você conhece rua por rua. 🎂', img: 'festa', fall: 'baloes', gar: 'bandeirinhas', c: ['#2a1a8a', '#8a2bd6', '#4dc3ff'], tint: ['#4dc3ff', '#b6ef2b', '#ff4d8d', '#ffd23f'], fx: ['🎂', '🎈', '🎉', '💵'] },
  junina: { id: 'junina', name: 'Festa Junina', hi: 'Viva São João', wish: 'Olha a entrega! É verdade! 🌽', img: 'junina', fall: 'brasas', gar: 'bandeirinhas', c: ['#1b1147', '#8f3413', '#ff9d3c'], tint: ['#ff4d4d', '#ffd23f', '#3ddc84', '#4d9bff', '#ff8ad8'], fx: ['🌽', '🔥', '🎶', '💵'] },
  pais: { id: 'pais', name: 'Dia dos Pais', hi: 'Feliz Dia dos Pais', wish: 'Para os reis da estrada e de casa. 👑', img: 'pais', fall: 'confete', gar: 'estrelas', c: ['#0c2a66', '#2563c9', '#ffd23f'], tint: ['#ffd23f', '#9ad1ff', '#ffffff'], fx: ['👑', '💙', '⭐', '💵'] },
  brasil: { id: 'brasil', name: 'Independência do Brasil', hi: 'Viva o Brasil', wish: 'Bom 7 de setembro na estrada. 🇧🇷', img: 'brasil', fall: 'confete', gar: 'bandeirinhas', c: ['#034a2d', '#0a7f43', '#ffd21f'], tint: ['#ffd21f', '#19c264', '#2f6bff', '#ffffff'], fx: ['🇧🇷', '💚', '💛', '💵'] },
  criancas: { id: 'criancas', name: 'Dia das Crianças', hi: 'Feliz Dia das Crianças', wish: 'Tem brinquedo a caminho de alguém. 🧸', img: 'festa', fall: 'baloes', gar: 'bandeirinhas', c: ['#4a1bb0', '#d1408f', '#ffd23f'], tint: ['#35c9ff', '#ffd23f', '#ff4d8d', '#b6ef2b'], fx: ['🧸', '🎈', '🍭', '💵'] },
  diwali: { id: 'diwali', name: 'Diwali', hi: 'Feliz Diwali', wish: 'A festa das luzes, celebrada na Índia. 🪔', img: 'diwali', fall: 'brasas', gar: 'luzes', c: ['#25083f', '#8a3a10', '#ffb800'], tint: ['#ffb800', '#ff8a00', '#ff5fa2'], fx: ['🪔', '✨', '🎆', '🪙'] },
  halloween: { id: 'halloween', name: 'Halloween', hi: 'Feliz Halloween', wish: 'Doces, travessuras e entregas no prazo. 🎃', img: 'halloween', fall: 'morcegos', gar: 'aboboras', c: ['#150726', '#4a1467', '#ff7a18'], tint: ['#ff7a18', '#b45cff', '#ffb347'], fx: ['🎃', '🦇', '🍬', '💵'] },
};

// Festas com data que muda de ano para ano e não sai de uma conta simples
const LUNAR: Record<number, string> = { 2027: '02-06', 2028: '01-26', 2029: '02-13', 2030: '02-03', 2031: '01-23' };
const DIWALI: Record<number, string> = { 2027: '10-29', 2028: '10-17', 2029: '11-05', 2030: '10-26' };

const p2 = (n: number) => String(n).padStart(2, '0');
/** n-ésimo domingo de um mês. */
function sunday(y: number, m: number, n: number) { const w = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); return `${y}-${p2(m)}-${p2(1 + ((7 - w) % 7) + (n - 1) * 7)}`; }

/** Festas de um ano: [festa, dia, começa, acaba]. A primeira que servir ganha, por isso as mais curtas vêm antes. */
function calendar(y: number): Season[] {
  const e = easter(y).toISOString().slice(0, 10); const d = (s: string) => `${y}-${s}`;
  const mk = (k: string, day: string, before: number, after = 0): Season => ({ ...D[k], day, from: addDays(day, -before), to: addDays(day, after) });
  return [
    mk('treslagoas', d('06-15'), 0), mk('namorados', d('06-12'), 2), mk('mulher', d('03-08'), 0), mk('patrick', d('03-17'), 0),
    { ...D.anonovo, day: d('01-01'), from: `${y - 1}-12-27`, to: d('01-02') },
    ...(LUNAR[y] ? [mk('chines', d(LUNAR[y]), 0, 0)] : []),
    { ...D.carnaval, day: addDays(e, -47), from: addDays(e, -51), to: addDays(e, -47) },
    { ...D.pascoa, day: e, from: addDays(e, -7), to: e },
    mk('maes', sunday(y, 5, 2), 3), { ...D.junina, day: d('06-24'), from: d('06-13'), to: d('06-30') },
    mk('pais', sunday(y, 8, 2), 3), mk('brasil', d('09-07'), 2), mk('criancas', d('10-12'), 2),
    mk('halloween', d('10-31'), 2), ...(DIWALI[y] ? [mk('diwali', d(DIWALI[y]), 0)] : []),
    { ...D.natal, day: d('12-25'), from: d('12-01'), to: d('12-26') },
  ];
}
const silent = (date: string) => { const e = easter(+date.slice(0, 4)).toISOString().slice(0, 10); return date.slice(5) === '11-02' || date === addDays(e, -2); }; // Finados e Sexta-feira Santa: sem festa
export function seasonOn(date: string): Season | null {
  if (silent(date)) return null; const y = +date.slice(0, 4);
  return [...calendar(y), ...calendar(y + 1)].find(s => date >= s.from && date <= s.to) || null;
}
/** Todas as festas daqui para a frente, por data (12 meses). */
export function upcoming(date: string): Season[] {
  const y = +date.slice(0, 4), seen = new Set<string>();
  return [...calendar(y), ...calendar(y + 1)].filter(s => s.to >= date).sort((a, b) => a.day.localeCompare(b.day)).filter(s => !seen.has(s.id) && !!seen.add(s.id));
}
export const daysTo = (s: Season, date = today()) => Math.round((Date.parse(s.day + 'T12:00:00Z') - Date.parse(date + 'T12:00:00Z')) / 864e5);

// ---- estado -----------------------------------------------------------------
const OFF = 'b2-festas';
let preview: string | null = null; let cur: Season | null = null; const subs = new Set<() => void>();
export const seasonsOn = () => { try { return localStorage.getItem(OFF) !== '0'; } catch { return true; } };
function apply() {
  const next = preview ? upcoming(today()).find(s => s.id === preview) || null : seasonsOn() ? seasonOn(today()) : null;
  if (next?.id === cur?.id && next?.day === cur?.day) return;
  cur = next; const r = document.documentElement;
  if (cur) { r.dataset.festa = cur.id; r.style.setProperty('--f1', cur.c[0]); r.style.setProperty('--f2', cur.c[1]); r.style.setProperty('--f3', cur.c[2]); }
  else { delete r.dataset.festa; ['--f1', '--f2', '--f3'].forEach(k => r.style.removeProperty(k)); }
  document.querySelector('link[rel=icon]')?.setAttribute('href', icone('64')); document.querySelector('link[rel=apple-touch-icon]')?.setAttribute('href', icone('apple'));
  subs.forEach(f => f());
}
export function setSeasons(on: boolean) { try { localStorage.setItem(OFF, on ? '1' : '0'); } catch { /* */ } preview = null; apply(); }
export function previewSeason(id: string | null) { preview = id; apply(); subs.forEach(f => f()); }
export const isPreview = () => preview != null;
export const season = () => cur;
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useSeason = () => useSyncExternalStore(sub, season, season);
export const usePreview = () => useSyncExternalStore(sub, isPreview, isPreview);
const ICONES: Record<string, string> = { natal: 'natal', anonovo: 'anonovo', treslagoas: 'aniversario', criancas: 'aniversario', carnaval: 'carnaval', junina: 'junina', halloween: 'halloween', pascoa: 'pascoa', namorados: 'coracao', maes: 'coracao', mulher: 'coracao', pais: 'coroa' };
/** Ícone do app com o enfeite da época. */
export const icone = (t: '192' | '512' | '64' | 'apple' = '192') => `/icons/${ICONES[cur?.id || ''] || 'base'}-${t}.png`;
/** Imagem do mascote com a roupa da festa de hoje. */
export const mascot = () => (cur ? `/media/festas/${cur.img}.webp` : '/media/mascote.webp');
export function startSeasons() { apply(); setInterval(apply, 60000); document.addEventListener('visibilitychange', () => { if (!document.hidden) apply(); }); }
