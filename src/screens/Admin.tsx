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

export default function Admin() {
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
  void brl;
  return (
    <>
      <TopBar title="Painel de administrador" />
      <div className="page" style={{ maxWidth: 980 }}>
        {err && <div className="callout warn"><Icon name="alert" /><p>{err}</p></div>}
        {!o && !err && <p className="muted">A carregar…</p>}
        {o && (
          <>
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
