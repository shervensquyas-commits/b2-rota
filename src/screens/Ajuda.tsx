import { useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { compressImage } from '../components/ui';
import { toast } from '../lib/store';
import { AREAS, STATUS_LABEL, myFeedback, sendFeedback, type FeedbackKind, type FeedbackRow } from '../lib/feedback';

const KINDS: { k: FeedbackKind; icon: string; t: string; d: string }[] = [
  { k: 'problema', icon: 'alert', t: 'Problema', d: 'Algo não funciona ou dá erro' },
  { k: 'sugestao', icon: 'sparkle', t: 'Sugestão', d: 'Uma ideia para melhorar' },
  { k: 'duvida', icon: 'info', t: 'Dúvida', d: 'Não sei como fazer algo' },
];
const PLACEHOLDER: Record<FeedbackKind, string> = {
  problema: 'O que aconteceu? O que estava a fazer antes? Ex.: tirei foto da lista de 2 páginas e só leu a primeira.',
  sugestao: 'O que gostaria que o app fizesse? Ex.: avisar quando estou perto da próxima entrega.',
  duvida: 'O que quer saber? Ex.: como mudo o valor que recebo da Shopee?',
};

export function Ajuda() {
  const [kind, setKind] = useState<FeedbackKind | null>(null);
  const [area, setArea] = useState('');
  const [msg, setMsg] = useState('');
  const [img, setImg] = useState('');
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState<FeedbackRow[]>([]);
  const load = () => myFeedback().then(setMine).catch(() => {});
  useEffect(() => { void load(); }, []);

  const pick = async (f?: File) => {
    if (!f) return;
    try {
      const b = await compressImage(f, 1000, 0.6);
      const r = new FileReader(); r.onload = () => setImg(String(r.result)); r.readAsDataURL(b);
    } catch { toast('Não consegui abrir essa imagem.', 'err'); }
  };
  const send = async () => {
    if (!kind || !area || msg.trim().length < 5) return;
    setBusy(true);
    const ok = await sendFeedback({ kind, area, message: msg.trim(), image: img || undefined });
    setBusy(false);
    toast(ok ? 'Recebido, obrigado! Vamos analisar e responder aqui.' : 'Sem internet: salvei e envio sozinho quando voltar a conexão.', ok ? 'ok' : 'info');
    setKind(null); setArea(''); setMsg(''); setImg(''); void load();
  };

  return (
    <div className="col" style={{ gap: 16 }}>
      <div className="card col" style={{ gap: 12 }}>
        <div><h3>O que quer enviar?</h3><p className="small muted">Cada envio chega à equipe do B2 Rota e usamos para corrigir e melhorar o app.</p></div>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }} role="radiogroup" aria-label="Tipo">
          {KINDS.map(k => (
            <button key={k.k} type="button" role="radio" aria-checked={kind === k.k} className={'opt-card fb-kind' + (kind === k.k ? ' on' : '')} onClick={() => setKind(k.k)}>
              <Icon name={k.icon as any} size={22} /><b>{k.t}</b><span className="tiny muted">{k.d}</span>
            </button>
          ))}
        </div>
        {kind && (
          <>
            <div className="field">
              <span className="lbl">Em que parte do app?</span>
              <div className="row wrap" style={{ gap: 6 }}>
                {AREAS.map(a => <button key={a} type="button" className={'chip ' + (area === a ? 'lime' : 'gray')} style={{ padding: '8px 12px', border: 0 }} onClick={() => setArea(a)}>{area === a && <Icon name="check" size={14} />}{a}</button>)}
              </div>
            </div>
            <div className="field">
              <label className="lbl" htmlFor="fb-msg">Descreva</label>
              <textarea id="fb-msg" className="input" rows={5} value={msg} onChange={e => setMsg(e.target.value)} placeholder={PLACEHOLDER[kind]} />
            </div>
            <div className="row wrap" style={{ gap: 10, alignItems: 'center' }}>
              <label className="btn soft sm" style={{ cursor: 'pointer' }}><Icon name="camera" size={16} /> {img ? 'Trocar imagem' : 'Juntar print (opcional)'}<input type="file" accept="image/*" hidden onChange={e => void pick(e.target.files?.[0])} /></label>
              {img && <><img src={img} alt="Print anexado" style={{ height: 56, borderRadius: 8, border: '1px solid var(--line)' }} /><button className="btn ghost sm" onClick={() => setImg('')}>Tirar</button></>}
            </div>
            <p className="tiny muted" style={{ margin: 0 }}>Vai junto: o seu nome, e-mail, a versão do app e o tipo de celular. Não vão as suas entregas nem endereços.</p>
            <button className="btn lime lg block" disabled={busy || !area || msg.trim().length < 5} onClick={send}>{busy ? 'Enviando…' : 'Enviar'} <Icon name="right" size={18} /></button>
          </>
        )}
      </div>

      <div className="card col" style={{ gap: 8 }}>
        <h3>Meus envios</h3>
        {!mine.length && <p className="small muted">Ainda não enviou nada. Quando enviar, você acompanha por aqui e vê a nossa resposta.</p>}
        {mine.map(f => (
          <div key={f.id} className="fb-row">
            <div className="row between" style={{ gap: 8 }}>
              <span className="small"><b>{KINDS.find(k => k.k === f.kind)?.t}</b> · {f.area}</span>
              <span className={'chip ' + (f.status === 'resolvido' ? 'lime' : f.status === 'analise' ? 'purple' : 'gray')}>{STATUS_LABEL[f.status || 'novo']}</span>
            </div>
            <p className="small" style={{ margin: '4px 0 0' }}>{f.message}</p>
            {f.admin_note && <p className="small fb-reply"><Icon name="bot" size={14} /> {f.admin_note}</p>}
            <span className="tiny muted">{f.created_at ? new Date(f.created_at).toLocaleDateString('pt-BR') : ''}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
