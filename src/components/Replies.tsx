import { useEffect, useState } from 'react';
import { Bot } from './Bot';
import { Icon } from './Icon';
import { Sheet } from './ui';
import { myFeedback, type FeedbackRow } from '../lib/feedback';
import { newsPending } from '../lib/version';
import { go } from '../lib/store';

const KEY = 'b2-replies';
const tag = (f: FeedbackRow) => f.id + ':' + (f.admin_note || '').length;
const seen = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };

/** O administrador respondeu a um problema ou sugestão: mostra a resposta sem a pessoa ter de a procurar. */
export function Replies({ hold }: { hold: boolean }) {
  const [rows, setRows] = useState<FeedbackRow[]>([]);
  const [news, setNews] = useState(newsPending); // primeiro as novidades, depois as respostas
  useEffect(() => {
    const check = () => { if (navigator.onLine && document.visibilityState === 'visible') void myFeedback().then(l => { const s = seen(); setRows(l.filter(f => f.admin_note && !s.includes(tag(f)))); }).catch(() => {}); };
    const t = setTimeout(check, 3000), i = setInterval(check, 5 * 60e3), n = setInterval(() => setNews(newsPending()), 1500);
    document.addEventListener('visibilitychange', check);
    return () => { clearTimeout(t); clearInterval(i); clearInterval(n); document.removeEventListener('visibilitychange', check); };
  }, []);
  const close = () => { try { localStorage.setItem(KEY, JSON.stringify([...seen(), ...rows.map(tag)].slice(-80))); } catch { /* */ } setRows([]); };
  const groups = new Map<string, FeedbackRow[]>(); rows.forEach(r => groups.set(r.admin_note!, [...(groups.get(r.admin_note!) || []), r]));
  return (
    <Sheet open={rows.length > 0 && !hold && !news} onClose={close} title="Sua resposta chegou 💜">
      <div className="col" style={{ gap: 14 }}>
        <div className="bot-chat"><Bot act="carta" /></div>
        {[...groups].map(([note, fs]) => (
          <div key={note} className="col" style={{ gap: 8 }}>
            {fs.map(f => <div key={f.id} className="small muted">Você escreveu: “{f.message.slice(0, 160)}”</div>)}
            <div className="fb-reply" style={{ whiteSpace: 'pre-wrap', display: 'block' }}><b>B2 Rota:</b> {note}</div>
            {fs.every(f => f.status === 'resolvido') && <span className="chip good" style={{ alignSelf: 'flex-start' }}><Icon name="check" size={12} /> Resolvido</span>}
          </div>
        ))}
        <button className="btn lime lg block" onClick={close}>Entendi</button>
        <button className="btn ghost block" onClick={() => { close(); go('perfil/ajuda'); }}>Mandar outra sugestão</button>
      </div>
    </Sheet>
  );
}
