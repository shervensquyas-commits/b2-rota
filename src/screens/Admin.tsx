import { useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { TopBar } from '../components/ui';
import { supabase } from '../lib/sync';
import { brl } from '../lib/format';

// Painel de administrador: contas, equipes, atividade e relatórios de rota.
// Os números vêm da função admin_overview() no Supabase (só funciona para e-mails em app_admins).
type Overview = {
  users: number; users_7d: number; active_7d: number; teams: number; deliveries_7d: number; delivered_7d: number;
  team_list: { name: string; created: string; members: string[] | null; deliveries: number; last: string | null }[];
  user_list: { email: string; name: string | null; team: string | null; created: string; last_login: string | null; confirmed: boolean }[];
  reports: { at: string; kind: string; v: string; device: string; n: number; app_km: number | null; app_min: number | null; ext_km: number | null; ext_min: number | null; problems: string[]; comment: string }[];
};

const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');

type Fb = { id: number; created_at: string; kind: string; area: string; message: string; name: string; email: string; team: string; device: string; app_version: string; image: string | null; status: string; admin_note: string | null };
const KIND_LABEL: Record<string, string> = { problema: 'Problema', sugestao: 'Sugestão', duvida: 'Dúvida' };
const ST = [['novo', 'Novo'], ['analise', 'Em análise'], ['resolvido', 'Resolvido'], ['arquivado', 'Arquivado']] as const;

function FeedbackAdmin() {
  const [list, setList] = useState<Fb[] | null>(null);
  const [filter, setFilter] = useState<'abertos' | 'todos'>('abertos');
  const [open, setOpen] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const load = async () => { const { data } = await supabase!.rpc('admin_feedback'); setList((data as Fb[]) || []); };
  useEffect(() => { void load(); }, []);
  const set = async (f: Fb, status: string) => {
    const { error } = await supabase!.rpc('admin_set_feedback', { p_id: f.id, p_status: status, p_note: note.trim() || null });
    if (error) return alertErr(error.message);
    setOpen(null); setNote(''); void load();
  };
  if (!list) return null;
  const shown = list.filter(f => filter === 'todos' || f.status === 'novo' || f.status === 'analise');
  const counts = { novo: list.filter(f => f.status === 'novo').length, analise: list.filter(f => f.status === 'analise').length };
  return (
    <div className="card">
      <div className="row between wrap" style={{ gap: 8 }}>
        <h3>Problemas e sugestões <span className="chip lime">{counts.novo} novos</span> {counts.analise > 0 && <span className="chip purple">{counts.analise} em análise</span>}</h3>
        <div className="row" style={{ gap: 6 }}>
          <button className={'btn sm ' + (filter === 'abertos' ? 'purple' : 'ghost')} onClick={() => setFilter('abertos')}>Abertos</button>
          <button className={'btn sm ' + (filter === 'todos' ? 'purple' : 'ghost')} onClick={() => setFilter('todos')}>Todos</button>
        </div>
      </div>
      {!shown.length && <p className="small muted">Nada por tratar.</p>}
      {shown.map(f => (
        <div key={f.id} className="fb-row">
          <div className="row between wrap" style={{ gap: 6 }}>
            <span className="small"><span className={'chip ' + (f.kind === 'problema' ? 'gray' : 'purple')}>{KIND_LABEL[f.kind]}</span> <b>{f.area}</b> · {f.name || '—'} ({f.email || 'sem e-mail'}){f.team ? ` · ${f.team}` : ''}</span>
            <span className="tiny muted">{when(f.created_at)} · {f.device} · v{f.app_version} · {ST.find(x => x[0] === f.status)?.[1]}</span>
          </div>
          <p className="small" style={{ margin: '6px 0', whiteSpace: 'pre-wrap' }}>{f.message}</p>
          {f.image && <a href={f.image} target="_blank" rel="noreferrer"><img src={f.image} alt="Print enviado" style={{ maxHeight: 160, borderRadius: 8, border: '1px solid var(--line)' }} /></a>}
          {f.admin_note && <p className="small fb-reply"><Icon name="bot" size={14} /> {f.admin_note}</p>}
          {open === f.id ? (
            <div className="col" style={{ gap: 6, marginTop: 6 }}>
              <textarea className="input" rows={2} placeholder="Resposta para a pessoa (aparece no app dela)" value={note} onChange={e => setNote(e.target.value)} />
              <div className="row wrap" style={{ gap: 6 }}>{ST.map(([k, l]) => <button key={k} className={'btn sm ' + (k === 'resolvido' ? 'lime' : 'soft')} onClick={() => set(f, k)}>{l}</button>)}<button className="btn ghost sm" onClick={() => setOpen(null)}>Cancelar</button></div>
            </div>
          ) : <button className="btn ghost sm" onClick={() => { setOpen(f.id); setNote(f.admin_note || ''); }}>Responder / mudar estado</button>}
        </div>
      ))}
    </div>
  );
}
let alertErr = (_m: string) => {};

type ErrRow = { id: number; created_at: string; where_: string; message: string; detail: string; email: string; name: string; ua: string };
function ErrorsAdmin() {
  const [list, setList] = useState<ErrRow[] | null>(null);
  useEffect(() => { supabase!.rpc('admin_errors').then(({ data }) => setList((data as ErrRow[]) || []), () => setList([])); }, []);
  if (!list) return null;
  return (
    <div className="card">
      <h3>Erros nos telemóveis <span className="chip gray">{list.length}</span></h3>
      <p className="small muted">Erros de sincronização e de fotos que o app encontrou, com quem e quando.</p>
      {!list.length && <p className="small muted">Nenhum erro registado.</p>}
      {list.slice(0, 30).map(e => (
        <div key={e.id} className="fb-row">
          <div className="row between wrap" style={{ gap: 6 }}><b className="small">{e.where_} · {e.name || '—'} ({e.email || 'sem e-mail'})</b><span className="tiny muted">{when(e.created_at)}</span></div>
          <p className="small" style={{ margin: '4px 0 0', fontFamily: 'ui-monospace, monospace', overflowWrap: 'anywhere' }}>{e.message}{e.detail ? ` — ${e.detail}` : ''}</p>
        </div>
      ))}
    </div>
  );
}

export default function Admin() {
  // só a conta de administrador vê esta página; qualquer outra volta ao Início
  const [allowed, setAllowed] = useState<boolean | null>(null);
  useEffect(() => {
    if (!supabase) { setAllowed(false); return; }
    supabase.rpc('is_app_admin').then(({ data }) => setAllowed(data === true), () => setAllowed(false));
  }, []);
  useEffect(() => { if (allowed === false) location.hash = ''; }, [allowed]);
  if (allowed !== true) return null;
  return <AdminPanel />;
}

function AdminPanel() {
  const [o, setO] = useState<Overview | null>(null);
  const [err, setErr] = useState('');
  const load = async () => {
    setErr('');
    if (!supabase) return setErr('A nuvem não está ligada nesta versão.');
    const { data, error } = await supabase.rpc('admin_overview').then(x => x, (e: any) => ({ data: null, error: { message: String(e?.message || e) } }));
    if (error) setErr(/sem_permissao/.test(error.message) ? 'Esta conta não é de administrador.' : /function|does not exist|schema cache/i.test(error.message) ? 'O painel ainda não foi ativado no servidor (falta aplicar supabase/admin.sql).' : /fetch|network/i.test(error.message) ? 'Sem ligação ao servidor. Tente de novo com internet.' : error.message);
    else setO(data as Overview);
  };
  useEffect(() => { void load(); }, []);
  alertErr = setErr;
  void brl;
  return (
    <>
      <TopBar title="Painel de administrador" />
      <div className="page" style={{ maxWidth: 980 }}>
        {err && <div className="callout warn"><Icon name="alert" /><p>{err}</p></div>}
        {!o && !err && <p className="muted">A carregar…</p>}
        {o && (
          <>
            <FeedbackAdmin />
            <ErrorsAdmin />
            <div className="grid g2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
              {([['Contas', o.users, `+${o.users_7d} nos últimos 7 dias`], ['Ativas (7 dias)', o.active_7d, 'enviaram dados'], ['Equipes', o.teams, ''], ['Entregas (7 dias)', o.deliveries_7d, `${o.delivered_7d} feitas`]] as const).map(([l, v, h]) => (
                <div key={l} className="card"><p className="eyebrow">{l}</p><b className="num" style={{ fontFamily: 'var(--display)', fontSize: '1.6rem' }}>{v}</b>{h && <p className="small muted">{h}</p>}</div>
              ))}
            </div>
            <div className="card">
              <h3>Pessoas ({o.user_list.length})</h3>
              <div style={{ overflowX: 'auto' }}>
                <table className="admin-table">
                  <thead><tr><th>Nome</th><th>E-mail</th><th>Equipe</th><th>Criou</th><th>Último login</th></tr></thead>
                  <tbody>{o.user_list.map((u, i) => <tr key={i}><td>{u.name || '—'}</td><td>{u.email}{!u.confirmed && <span className="chip gray" style={{ marginLeft: 6 }}>por confirmar</span>}</td><td>{u.team || <span className="muted">sem equipe</span>}</td><td>{when(u.created)}</td><td>{when(u.last_login)}</td></tr>)}</tbody>
                </table>
              </div>
            </div>
            <div className="card">
              <div className="row between"><h3>Equipes</h3><button className="btn ghost sm" onClick={load}><Icon name="refresh" size={16} /> Atualizar</button></div>
              <div style={{ overflowX: 'auto' }}>
                <table className="admin-table">
                  <thead><tr><th>Equipe</th><th>Pessoas</th><th>Entregas</th><th>Última atividade</th></tr></thead>
                  <tbody>{o.team_list.map((t, i) => <tr key={i}><td>{t.name}</td><td>{(t.members || []).join(', ')}</td><td className="num">{t.deliveries}</td><td>{when(t.last)}</td></tr>)}</tbody>
                </table>
              </div>
            </div>
            <div className="card">
              <h3>Relatórios de rota</h3>
              <p className="small muted">“manual” = alguém tocou em Reportar problema. “auto” = números de cada otimização (app vs Geoapify).</p>
              <div style={{ overflowX: 'auto' }}>
                <table className="admin-table">
                  <thead><tr><th>Quando</th><th>Tipo</th><th>Paradas</th><th>App</th><th>Geoapify</th><th>Problema</th></tr></thead>
                  <tbody>{o.reports.map((r, i) => (
                    <tr key={i}><td>{when(r.at)}</td><td><span className={'chip ' + (r.kind === 'manual' ? 'lime' : 'gray')}>{r.kind}</span></td><td className="num">{r.n}</td>
                      <td className="num">{r.app_km ?? '—'} km · {r.app_min != null ? Math.round(r.app_min) : '—'} min</td>
                      <td className="num">{r.ext_km ?? '—'} km · {r.ext_min != null ? Math.round(r.ext_min) : '—'} min</td>
                      <td>{[...(r.problems || []), r.comment].filter(Boolean).join(' · ')}</td></tr>
                  ))}</tbody>
                </table>
              </div>
              {!o.reports.length && <p className="small muted">Ainda sem relatórios.</p>}
            </div>
          </>
        )}
      </div>
    </>
  );
}
