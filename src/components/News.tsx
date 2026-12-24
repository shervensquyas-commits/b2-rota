import { useState } from 'react';
import { Bot } from './Bot';
import { Icon } from './Icon';
import { Sheet } from './ui';
import { BUILD, NEWS, busy, onRoute, markNewsSeen, newsPending, retryUpdate, useUpdateCurrent, useUpdateReady, useUpdateStuck } from '../lib/version';
import { useOnline } from '../lib/store';

export function NewsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const n = NEWS[0]; const current = useUpdateCurrent(), online = useOnline();
  return (
    <Sheet open={open} onClose={onClose} title="Novidades do B2 Rota">
      <div className="col" style={{ gap: 14 }}>
        <div className="bot-chat"><Bot act="entrega" /></div>
        <div className="news-head"><Icon name="sparkle" size={22} /><div><b>{n.title}</b><span>Atualizado em {n.date.split('-').reverse().join('/')}</span></div></div>
        {n.items.map(x => <div key={x.t} className="news-row"><span className="badge-ic"><Icon name={x.i as any} size={18} /></span><div><b>{x.t}</b><p>{x.d}</p></div></div>)}
        <button className="btn lime lg block" onClick={onClose}>Entendi</button>
        <span className="tiny muted" style={{ textAlign: 'center' }}>{current && online ? 'Você está atualizado · ' : ''}Versão {BUILD}</span>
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
  const ready = useUpdateReady(), stuck = useUpdateStuck(), online = useOnline(); const [going, setGoing] = useState(false);
  const run = (f: () => Promise<unknown>) => { setGoing(true); void f().finally(() => setGoing(false)); };
  if (ready && !going && busy()) return <div className="update-bar" role="status"><Icon name="sparkle" size={16} /><span>{onRoute() || /^#rotas\/nav/.test(location.hash) ? 'Atualizar depois da rota' : 'Atualizar quando terminar aqui'}</span></div>;
  if (ready) return <div className="update-bar" role="status"><Icon name={online ? 'sparkle' : 'wifiOff'} size={16} /><span>{online ? 'Versão nova pronta. Atualização automática em momento seguro.' : 'Sem internet. Atualizo quando a conexão voltar.'}</span></div>;
  if (!stuck || /^#rotas\/nav/.test(location.hash)) return null; // a navegar, não ocupa a tela
  return <div className="update-bar" role="status"><Icon name={online ? 'refresh' : 'wifiOff'} size={16} /><span>{going ? 'Procurando a versão nova…' : online ? 'A versão nova ainda não foi instalada. Pode continuar com esta: suas entregas estão guardadas.' : 'Continue com esta versão: suas entregas estão guardadas. Quando a internet voltar, tente de novo.'}</span>{!going && online && !busy() && <button onClick={() => run(retryUpdate)}>Tentar de novo</button>}</div>;
}
