import { useNovo } from '../novo/novo';
import { useSeason } from '../lib/season';
import { Bot } from './Bot';
import { payRate } from '../lib/pay';
import { today } from '../lib/format';
import { useEffect, useRef, useState } from 'react';
import { abreAjudante } from './Ajudante';
import { abreGuia } from './Guia';
import { Sheet } from './ui';
import { Icon } from './Icon';
import { achaId, KB_ITEMS, limpaIA, pontuaKB, searchKB, type KB } from '../lib/kb';
import { acorda, calaFaq, falaFaq } from '../lib/voz';
import { go, useData, useOnline, useRoute } from '../lib/store';
import { periodToday, periodWeek, periodMonth } from '../lib/calc';
import { brl } from '../lib/format';
import { getSession } from '../lib/db';

interface M { role: 'user' | 'assistant'; content: string; go?: string; guia?: string }

export function Assistant() {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<M[]>([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const online = useOnline();
  const data = useData();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs, busy]);
  useEffect(() => { const f = () => setOpen(false); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);

  const [talk, setTalk] = useState(false);
  useEffect(() => { if (msgs[msgs.length - 1]?.role !== 'assistant') return; setTalk(true); const t = setTimeout(() => setTalk(false), 2600); return () => clearTimeout(t); }, [msgs]);
  useEffect(() => { const f = (e: Event) => { setOpen(true); const t = (e as CustomEvent).detail; if (typeof t === 'string' && t) setTimeout(() => void perg.current(t), 50); }; addEventListener('b2-ask', f); return () => removeEventListener('b2-ask', f); }, []);

  const name = getSession()?.name || '';
  const context = () => {
    if (!data.ready) return '';
    const d = periodToday(data), w = periodWeek(data), m = periodMonth(data);
    const g = data.settings.goals;
    return [
      `Pessoa: ${getSession()?.name || ''}${getSession()?.teamName ? ` (equipe ${getSession()!.teamName})` : ''}.`,
      `Hoje: ${d.delivered} entregues, ${d.pending} pendentes, ganho ${brl(d.revenue)}, lucro ${brl(d.profit)}.`,
      `Semana: ${w.delivered} entregas, lucro ${brl(w.profit)} (meta ${brl(g.profitWeek)}), gastos ${brl(w.spending)} (teto ${brl(g.spendWeek)}).`,
      `Mês: ${m.delivered} entregas, lucro ${brl(m.profit)} (meta ${brl(g.profitMonth)}).`,
      `Carro: ${data.vehicle?.model || 'não cadastrado'} ${data.vehicle?.kmPerL || ''} km/L; combustível ${brl(data.settings.fuelPrice)}/L; valor padrão por pacote ${brl(data.settings.payDefault)}; hoje cada pacote vale ${brl(payRate(today(), undefined, data).rate)}${payRate(today(), undefined, data).x !== 1 ? ` (${payRate(today(), undefined, data).why})` : ''}; feriado paga ×${data.settings.payHolidayX ?? 1}.`,
      `Contas por pagar: ${data.bills.filter(b => !b.paidAt).length}. Danos abertos no carro: ${data.damages.filter(x => x.status === 'aberto').length}.`,
    ].join('\n');
  };

  useEffect(() => { if (!open) calaFaq(); }, [open]);
  const daKB = (k: KB): M => { void falaFaq(k.id); return { role: 'assistant', content: k.a, go: k.go, guia: k.guia }; };
  const perg = useRef<(t: string) => Promise<void>>(async () => {});
  const ask = async (text: string) => {
    const t = text.trim(); if (!t || busy) return; acorda();
    const next: M[] = [...msgs, { role: 'user', content: t }];
    setMsgs(next); setQ(''); setBusy(true);
    // pergunta conhecida: responde na hora, com os nomes certos e sem gastar IA
    const p = pontuaKB(t), local = p[0]?.k, igual = KB_ITEMS.find(k => k.q === t) || (p[0] && p[0].s >= 3 && p[0].s >= (p[1]?.s || 0) * 1.5 && !/\b(meu|minha|hoje|ontem|semana|mes|m[eê]s)\b/i.test(t) ? local : null);
    if (igual) { setMsgs([...next, daKB(igual)]); setBusy(false); return; }
    if (online) {
      try {
        const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 20000);
        const r = await fetch('/api/assistant', { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: next.map(({ role, content }) => ({ role, content })), context: context(), v: 2 }) });
        clearTimeout(tm);
        if (r.ok) { const j = await r.json(); if (j.text) { const k = achaId(j.text); if (!k) void falaFaq('escrevi'); setMsgs([...next, k ? daKB(k) : { role: 'assistant', content: limpaIA(j.text, msgs.length > 0) }]); setBusy(false); return; } }
      } catch { /* responde offline */ }
    }
    const hits = searchKB(t, 2);
    const reply: M = hits.length
      ? { ...daKB(hits[0]), content: hits[0].a + (hits[1] ? `\n\nTalvez também ajude: ${hits[1].q}` : '') }
      : { role: 'assistant', content: 'Não encontrei isso. Só sei ajudar com o B2 Rota: entregas, rotas, mapa, plano do dia, financeiro, metas e o carro. Tente perguntar de outra forma.' };
    if (!hits.length) void falaFaq('naosei');
    setMsgs([...next, reply]); setBusy(false);
  };

  perg.current = ask;
  useSeason(); const rt = useRoute();
  const socorro = () => { setOpen(false); go('perfil/ajuda'); };
  const sugest = ['Como coloco a lista do dia no app?', 'Como faço a rota mais curta?', 'O que posso pedir falando?', 'Como sei se me pagaram certo?'];

  const nv = useNovo();
  return (
    <>
      {!nv && <button className={'fab' + (rt.screen === 'inicio' ? '' : ' canto')} aria-label="Abrir assistente B2-Bot" onClick={() => setOpen(true)}>
        <Bot head live />
      </button>}
      <Sheet open={open} onClose={() => setOpen(false)} title="B2-Bot · ajuda">
        <div className="bot-chat"><Bot live act={busy ? 'pensa' : talk ? 'fala' : undefined} play={{ act: 'aceno', n: open ? 1 : 0 }} /></div>
        <div className="chat">
          <div className="bubble bot">
            Olá{name ? `, ${name}` : ''}! Sou o B2-Bot 💜 Pode me perguntar qualquer coisa sobre o app.
            {!online && <><br /><span className="small muted">Sem internet agora: respondo com o guia salvo no celular.</span></>}
          </div>
          {msgs.map((m, i) => (
            <div key={i} className={'bubble ' + (m.role === 'user' ? 'me' : 'bot')}>
              {m.content}
              {(m.go || m.guia) && m.role === 'assistant' && (
                <div className="row wrap" style={{ marginTop: 8, gap: 8 }}>{m.guia && <button className="btn purple sm" onClick={() => abreGuia(m.guia!)}><Icon name="play" size={15} /> Ver passo a passo</button>}{m.go && <button className="btn soft sm" onClick={() => { setOpen(false); go(m.go!); }}>Abrir no app <Icon name="right" size={16} /></button>}</div>
              )}
            </div>
          ))}
          {busy && <div className="bubble bot muted">Pensando…</div>}
          <div ref={end} />
        </div>
        <button className="btn purple block" style={{ marginTop: 12 }} onClick={() => { setOpen(false); abreAjudante(); }}><Icon name="mic" size={18} /> Falar para eu fazer</button>
        {(!msgs.length || /n[aã]o (funciona|abre|l[eê]|carrega|vai|deu|aparece)|erro|trav|bug|sumiu|errad|problema|quebr/i.test(msgs[msgs.length - 2]?.content || '')) && <button className="btn soft block" style={{ marginTop: 12 }} onClick={socorro}><Icon name="alert" size={18} /> Algo não está funcionando</button>}
        {!msgs.length && (
          <div className="row wrap" style={{ marginTop: 12 }}>
            {sugest.map(s => <button key={s} className="chip purple" style={{ border: 0, padding: '8px 12px' }} onClick={() => ask(s)}>{s}</button>)}
          </div>
        )}
        <form className="row" style={{ marginTop: 14 }} onSubmit={e => { e.preventDefault(); void ask(q); }}>
          <input className="input grow" value={q} onChange={e => setQ(e.target.value)} placeholder="Escreva a sua dúvida…" aria-label="Pergunta" />
          <button className="btn purple" aria-label="Enviar" disabled={busy || !q.trim()}><Icon name="send" size={18} /></button>
        </form>
<button className="btn soft block" style={{ marginTop: 14 }} onClick={() => { setOpen(false); go('perfil/duvidas'); }}><Icon name="search" size={18} /> Todas as dúvidas e guias</button>
      </Sheet>
    </>
  );
}
