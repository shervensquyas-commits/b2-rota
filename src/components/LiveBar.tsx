import { useEffect } from 'react';
import type { Data } from '../lib/store';
import { toast } from '../lib/store';
import { answerLive, liveData, startLive, stopLive, useLive } from '../lib/live';
import { Bot } from './Bot';
import { Icon } from './Icon';

/** Convite (fica até a pessoa decidir) e aviso fixo enquanto partilha. */
export function LiveBar({ data, uid, pending }: { data: Data; uid: string; pending: number }) {
  const l = useLive();
  useEffect(() => startLive(uid), [uid]);
  useEffect(() => { liveData(data.deliveries as any, pending); }, [data.deliveries, pending, l.status]);
  if (l.status === 'convidada') return (
    <section className="live-ask" aria-label="Convite do suporte">
      <div className="live-bot"><Bot head live /></div>
      <div className="grow">
        <b>O suporte quer acompanhar sua rota ao vivo</b>
        <p>Assim dá para ver na hora o que está falhando. Vai ser mostrado: sua posição, a ordem das entregas, os avisos do app e quando você abre o Waze ou o Maps. Só com o app aberto, e você para quando quiser. Termina sozinho em 12 horas.</p>
        <div className="row wrap"><button className="btn lime sm" disabled={l.busy} onClick={async () => { if (await answerLive(true)) toast('Compartilhando ao vivo. Para parar, toque em Parar.'); else toast('Não deu para responder agora. Tente de novo.', 'err'); }}>Aceitar e compartilhar</button>
          <button className="btn ghost sm" disabled={l.busy} onClick={() => void answerLive(false)}>Agora não</button></div>
      </div>
    </section>);
  if (l.status !== 'ativa') return null;
  return <div className="live-on" role="status"><i className={l.ok ? '' : 'off'} /><span>{l.ok ? 'Sua posição está sendo compartilhada com o suporte' : 'Compartilhando: sem internet agora'}</span><button onClick={() => void stopLive()}><Icon name="x" size={14} /> Parar</button></div>;
}
