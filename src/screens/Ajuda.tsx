import { useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { STATUS_LABEL, myFeedback, type FeedbackRow } from '../lib/feedback';
import { Conversa } from '../components/Conversa';

const ETAPA: Record<string, number> = { novo: 1, analise: 2, resolvido: 3, arquivado: 3 };

export function Ajuda() {
  const [mine, setMine] = useState<FeedbackRow[]>([]);
  const load = () => myFeedback().then(setMine).catch(() => {});
  useEffect(() => { void load(); }, []);

  return (
    <div className="col" style={{ gap: 16 }}>
      <Conversa enviou={load} />

      <div className="card col" style={{ gap: 8 }}>
        <h3>Meus envios</h3>
        {!mine.length && <p className="small muted">Ainda não enviou nada. Quando enviar, você acompanha por aqui e vê a nossa resposta.</p>}
        {mine.map(f => (
          <div key={f.id} className="fb-row">
            <div className="row between" style={{ gap: 8 }}>
              <span className="small"><b>{{ problema: 'Problema', sugestao: 'Ideia', duvida: 'Dúvida' }[f.kind]}</b> · {f.area}</span>
              <span className={'chip ' + (f.status === 'resolvido' ? 'lime' : f.status === 'analise' ? 'purple' : 'gray')}>{STATUS_LABEL[f.status || 'novo']}</span>
            </div>
            <p className="small" style={{ margin: '4px 0 0' }}>{f.message}</p>
            <div className="fb-etapas" aria-hidden="true">{[1, 2, 3].map(n => <i key={n} className={(ETAPA[f.status || 'novo'] || 1) >= n ? 'on' : ''} />)}</div>
            {f.admin_note && <p className="small fb-reply"><Icon name="bot" size={14} /> {f.admin_note}</p>}
            <span className="tiny muted">{f.created_at ? new Date(f.created_at).toLocaleDateString('pt-BR') : ''}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
