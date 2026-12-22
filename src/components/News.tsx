import { useState } from 'react';
import { Bot } from './Bot';
import { Icon } from './Icon';
import { Sheet } from './ui';
import { BUILD, NEWS, applyUpdate, markNewsSeen, newsPending, useUpdateReady } from '../lib/version';

export function NewsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const n = NEWS[0];
  return (
    <Sheet open={open} onClose={onClose} title="Novidades do B2 Rota">
      <div className="col" style={{ gap: 14 }}>
        <div className="bot-chat"><Bot act="entrega" /></div>
        <div className="news-head"><Icon name="sparkle" size={22} /><div><b>{n.title}</b><span>Atualizado em {n.date.split('-').reverse().join('/')}</span></div></div>
        {n.items.map(x => <div key={x.t} className="news-row"><span className="badge-ic"><Icon name={x.i as any} size={18} /></span><div><b>{x.t}</b><p>{x.d}</p></div></div>)}
        <button className="btn lime lg block" onClick={onClose}>Entendi</button>
        <span className="tiny muted" style={{ textAlign: 'center' }}>Versão {BUILD}</span>
      </div>
    </Sheet>
  );
}
/** Abre sozinho uma vez por novidade, depois de o app se atualizar. */
export function NewsAuto({ hold }: { hold?: boolean }) {
  const [open, setOpen] = useState(newsPending);
  return <NewsSheet open={open && !hold} onClose={() => { markNewsSeen(); setOpen(false); }} />;
}
/** Faixa fixa enquanto há versão nova à espera (não desaparece como um aviso rápido). */
export function UpdateBar() {
  const ready = useUpdateReady(); const [going, setGoing] = useState(false);
  if (!ready) return null;
  return <div className="update-bar" role="status"><Icon name="sparkle" size={16} /><span>{going ? 'Atualizando…' : 'Tem versão nova do app'}</span>{!going && <button onClick={() => { setGoing(true); void applyUpdate(); }}>Atualizar</button>}</div>;
}
