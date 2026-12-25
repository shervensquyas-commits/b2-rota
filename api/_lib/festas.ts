// Mensagens das festas que chegam por notificação. Datas no calendário de Três Lagoas.
const p2 = (n: number) => String(n).padStart(2, '0');
function easter(y: number) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451); return Date.UTC(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1); }
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const sunday = (y: number, m: number, n: number) => `${y}-${p2(m)}-${p2(1 + ((7 - new Date(Date.UTC(y, m - 1, 1)).getUTCDay()) % 7) + (n - 1) * 7)}`;
export interface Festa { key: string; title: (n: string) => string; body: string }
const c = (n: string) => (n ? `, ${n}` : '');
export const localDay = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: 'America/Campo_Grande' });
export function festaDe(day: string): Festa | null {
  const y = +day.slice(0, 4), e = easter(y); const F = (key: string, title: (n: string) => string, body: string): Festa => ({ key: `${key}-${y}`, title, body });
  const fixed: Record<string, Festa> = {
    '12-24': F('vespera', n => `Feliz véspera de Natal${c(n)}! 🎅`, 'Tem um trenó passando no seu app. Abra e veja os presentes!'),
    '12-25': F('natal', n => `Feliz Natal${c(n)}! 🎄`, 'Que seu dia seja de abraço e mesa cheia. Boas festas!'),
    '12-31': F('reveillon', n => `Último dia do ano${c(n)}! ✨`, 'Obrigado por cada entrega. Que a virada seja linda!'),
    '01-01': F('anonovo', n => `Feliz Ano Novo${c(n)}! 🎆`, 'Que seja um ano de caminhos abertos e bons ganhos.'),
    '03-08': F('mulher', () => 'Feliz Dia da Mulher! 💜', 'Força, respeito e reconhecimento, hoje e sempre.'),
    '06-12': F('namorados', n => `Feliz Dia dos Namorados${c(n)}! 💘`, 'Hoje tem muito carinho dentro dos pacotes.'),
    '06-15': F('treslagoas', () => 'Parabéns, Três Lagoas! 🎂', 'A cidade que você conhece rua por rua faz aniversário.'),
    '06-24': F('junina', n => `Viva São João${c(n)}! 🌽`, 'Olha a entrega! É verdade!'),
    '09-07': F('brasil', n => `Viva o Brasil${c(n)}! 💚💛`, 'Bom 7 de Setembro na estrada.'),
    '10-12': F('criancas', n => `Feliz Dia das Crianças${c(n)}! 🧸`, 'Tem brinquedo a caminho de alguém.'),
    '10-31': F('halloween', n => `Feliz Halloween${c(n)}! 🎃`, 'Doces, travessuras e entregas no prazo.'),
  };
  if (day === iso(e)) return F('pascoa', n => `Feliz Páscoa${c(n)}! 🐰`, 'Um recomeço doce para você e sua família.');
  if (day === iso(e - 47 * 864e5)) return F('carnaval', n => `Bom Carnaval${c(n)}! 🎭`, 'Alegria na rua e cuidado no trânsito.');
  if (day === sunday(y, 5, 2)) return F('maes', () => 'Feliz Dia das Mães! 💐', 'Para quem cuida de tudo e ainda faz a rota.');
  if (day === sunday(y, 8, 2)) return F('pais', () => 'Feliz Dia dos Pais! 👑', 'Um abraço para todos os pais da estrada.');
  return fixed[day.slice(5)] || null;
}

/** Enfeite do ícone do app em cada dia: as mesmas datas do app (src/lib/season.ts). */
export function enfeite(day: string): string {
  const y = +day.slice(0, 4), md = day.slice(5), e = easter(y), d = (n: number) => iso(e + n * 864e5), entre = (a: string, b: string) => day >= a && day <= b;
  if (md === '11-02' || day === d(-2)) return 'base';
  if (md >= '12-27' || md <= '01-02') return 'anonovo';
  if (md >= '12-01') return 'natal';
  if (md === '06-15' || (md >= '10-10' && md <= '10-12')) return 'aniversario';
  if ((md >= '06-10' && md <= '06-12') || md === '03-08') return 'coracao';
  if (entre(d(-51), d(-47))) return 'carnaval';
  if (entre(d(-7), d(0))) return 'pascoa';
  const antes = (s: string, n: number) => iso(Date.parse(s + 'T00:00:00Z') - n * 864e5), m = sunday(y, 5, 2), p = sunday(y, 8, 2);
  if (entre(antes(m, 3), m)) return 'coracao';
  if (entre(antes(p, 3), p)) return 'coroa';
  if (md >= '06-13' && md <= '06-30') return 'junina';
  if (md >= '10-29' && md <= '10-31') return 'halloween';
  return 'base';
}
