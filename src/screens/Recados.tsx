import { useEffect, useState } from 'react';
import { Bot } from '../components/Bot';
import { Icon } from '../components/Icon';
import { Confirm } from '../components/ui';
import { KINDS, windowText, type MsgKind } from '../lib/messages';
import { toast } from '../lib/store';
import { supabase } from '../lib/sync';

type U = { id: string; name: string | null; email: string }; type T = { id: string; name: string };
type Row = { id: number; at: string; kind: MsgKind; title: string; body: string; starts: string | null; ends: string | null; cancelled: boolean; user: string | null; team: string | null; reads: { user: string; at: string }[]; to: string[] };
const LOCAL_TZ = 'America/Campo_Grande';
const pad = (n: number) => String(n).padStart(2, '0');
const toInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const when = (s: string) => new Date(s).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const there = (d: Date) => d.toLocaleString('pt-BR', { timeZone: LOCAL_TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

async function api(body: object) {
  const { data } = await supabase!.auth.getSession(); const t = data.session?.access_token; if (!t) throw new Error('Entre de novo na conta.');
  const r = await fetch('/api/push', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'erro ' + r.status); return j as { sent?: number; devices?: number; people?: number };
}

/** O administrador escreve um recado; o mascote entrega dentro do app e a notificação chega com ele fechado. */
export function Recados({ users, teams }: { users: U[]; teams: T[] }) {
  const [kind, setKind] = useState<MsgKind>('aviso'); const [to, setTo] = useState('all'); const [title, setTitle] = useState(''); const [body, setBody] = useState('');
  const [start, setStart] = useState(() => { const d = new Date(Date.now() + 36e5); d.setMinutes(0, 0, 0); return toInput(d); }); const [mins, setMins] = useState(15);
  const [rows, setRows] = useState<Row[] | null>(null); const [push, setPush] = useState<string[]>([]); const [ask, setAsk] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [open, setOpen] = useState<number | null>(null);
  const load = async () => { const { data, error } = await supabase!.rpc('admin_messages'); if (error) return setErr(error.message); setErr(''); setRows((data as any).list); setPush((data as any).push_users); };
  useEffect(() => { void load(); void api({ init: true }).catch(e => setErr('Notificações: ' + e.message)); const i = setInterval(() => { if (!document.hidden) void load(); }, 20000); return () => clearInterval(i); }, []);

  const nm = (id: string) => { const u = users.find(x => x.id === id); return u?.name || u?.email || 'conta apagada'; };
  const dest = to === 'all' ? 'todas as pessoas' : to[0] === 't' ? `a equipe ${teams.find(t => t.id === to.slice(1))?.name || ''}` : nm(to.slice(1));
  const maint = kind === 'manutencao'; const s = new Date(start), e = new Date(+s + mins * 60e3); const badTime = maint && (!(+s > 0) || +e < Date.now());
  const draft = { title: title.trim() || (maint ? 'O app vai parar um pouquinho' : ''), starts: maint && !badTime ? s.toISOString() : null, ends: maint && !badTime ? e.toISOString() : null };
  const send = async () => {
    if (busy) return; setBusy(true);
    try {
      const { data, error } = await supabase!.rpc('admin_send_message', { p_kind: kind, p_title: draft.title, p_body: body.trim(), p_user: to[0] === 'u' ? to.slice(1) : null, p_team: to[0] === 't' ? to.slice(1) : null, p_starts: draft.starts, p_ends: draft.ends });
      if (error) throw error;
      setTitle(''); setBody('');
      try { const r = await api({ id: data }); toast(r.sent ? `Recado enviado. Notificação em ${r.sent} ${r.sent === 1 ? 'aparelho' : 'aparelhos'}.` : 'Recado enviado. Aparece quando abrirem o app.'); }
      catch (x: any) { toast('O recado ficou no app, mas a notificação falhou: ' + x.message, 'err'); }
      await load();
    } catch (x: any) { toast(x.message || 'Não foi possível enviar.', 'err'); } finally { setBusy(false); }
  };
  const cancel = async (id: number) => { const { error } = await supabase!.rpc('admin_cancel_message', { p_id: id }); if (error) toast(error.message, 'err'); else { toast('Recado retirado.'); void load(); } };
  return (
    <div className="col" style={{ gap: 14 }}>
      {err && <div className="callout warn"><Icon name="alert" /><p>{err}</p></div>}
      <div className="card col" style={{ gap: 14 }}>
        <h3>Novo recado</h3>
        <label className="field"><span className="lbl">Para</span>
          <select className="input" value={to} onChange={x => setTo(x.target.value)}>
            <option value="all">Todas as pessoas</option>
            <optgroup label="Uma equipe">{teams.map(t => <option key={t.id} value={'t' + t.id}>{t.name}</option>)}</optgroup>
            <optgroup label="Uma pessoa">{users.map(u => <option key={u.id} value={'u' + u.id}>{u.name || u.email}{push.includes(u.id) ? ' · recebe com o app fechado' : ''}</option>)}</optgroup>
          </select></label>
        <div className="row wrap" style={{ gap: 8 }} role="group" aria-label="Tipo de recado">{(Object.keys(KINDS) as MsgKind[]).map(k => <button key={k} className={'btn sm ' + (kind === k ? 'purple' : 'soft')} aria-pressed={kind === k} onClick={() => setKind(k)}><Icon name={KINDS[k].i as any} size={15} /> {KINDS[k].l}</button>)}</div>
        {maint && <div className="col" style={{ gap: 6 }}>
          <div className="row wrap" style={{ gap: 10 }}>
            <label className="field grow"><span className="lbl">Começa (seu horário)</span><input className="input" type="datetime-local" value={start} onChange={x => setStart(x.target.value)} /></label>
            <label className="field"><span className="lbl">Duração</span><select className="input" value={mins} onChange={x => setMins(+x.target.value)}>{[5, 10, 15, 30, 60, 120, 240].map(n => <option key={n} value={n}>{n < 60 ? `${n} min` : `${n / 60} h`}</option>)}</select></label>
          </div>
          <p className={'small ' + (badTime ? '' : 'muted')} style={badTime ? { color: 'var(--bad)' } : undefined}>{badTime ? 'Esse horário já passou.' : `Em Três Lagoas: ${there(s)}. Cada pessoa vê no horário do celular dela.`}</p>
        </div>}
        <label className="field"><span className="lbl">Título</span><input className="input" maxLength={80} value={title} onChange={x => setTitle(x.target.value)} placeholder={maint ? 'O app vai parar um pouquinho' : 'Ex.: Amanhã a lista sai mais cedo'} /></label>
        <label className="field"><span className="lbl">Texto (opcional)</span><textarea className="input" rows={3} maxLength={400} value={body} onChange={x => setBody(x.target.value)} /></label>
        <div className="msg-prev" aria-label="Como vai aparecer"><div className="bot-pop-say"><b>{draft.title || 'Título do recado'}</b><span>{[windowText(draft), body.trim()].filter(Boolean).join(' ') || 'O texto aparece aqui.'}</span></div><div className="bot-pop-bot"><Bot act={KINDS[kind].act} key={kind} /></div></div>
        <button className="btn lime lg block" disabled={busy || !draft.title || badTime} onClick={() => setAsk(true)}><Icon name="send" size={18} /> {busy ? 'Enviando…' : 'Enviar recado'}</button>
      </div>
      <Confirm open={ask} title="Enviar recado?" text={`"${draft.title}" vai para ${dest}.`} ok="Enviar" onOk={() => { setAsk(false); void send(); }} onClose={() => setAsk(false)} />
      <div className="card">
        <h3>Enviados</h3>
        {rows && !rows.length && <p className="small muted" style={{ marginTop: 8 }}>Ainda não enviou nenhum. Quando enviar, aqui aparece quem já leu.</p>}
        {rows?.map(r => { const read = new Set(r.reads.map(x => x.user)); const over = !!r.ends && +new Date(r.ends) < Date.now(); return (
          <div key={r.id} className="fb-row" style={r.cancelled ? { opacity: .55 } : undefined}>
            <div className="row between wrap" style={{ gap: 6 }}><b className="small">{r.title}</b><span className="tiny muted">{when(r.at)}</span></div>
            {(r.starts || r.body) && <p className="small muted" style={{ margin: '4px 0', whiteSpace: 'pre-wrap' }}>{[r.starts ? `${when(r.starts)} até ${when(r.ends!).slice(-5)}.` : '', r.body].filter(Boolean).join(' ')}</p>}
            <div className="row wrap" style={{ gap: 8, marginTop: 6 }}>
              <span className="chip gray">{KINDS[r.kind].l}</span>
              <button className={'chip ' + (read.size >= r.to.length ? 'good' : 'purple')} style={{ border: 0 }} aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>{read.size} de {r.to.length} {r.to.length === 1 ? 'leu' : 'leram'}</button>
              {r.cancelled ? <span className="chip gray">retirado</span> : !over && <button className="btn ghost sm" onClick={() => void cancel(r.id)}>Retirar</button>}
            </div>
            {open === r.id && <div className="col" style={{ gap: 4, marginTop: 8 }}>{r.to.map(id => { const x = r.reads.find(k => k.user === id); return <span key={id} className="small">{nm(id)}: {x ? `leu em ${when(x.at)}` : push.includes(id) ? 'ainda não leu' : 'ainda não leu (só vê ao abrir o app)'}</span>; })}</div>}
          </div>); })}
      </div>
    </div>
  );
}
