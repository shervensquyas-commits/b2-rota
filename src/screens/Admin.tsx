import { BUILD } from '../lib/version';
import { lerPacote, linhas } from '../lib/diag';
import { useNovo } from '../novo/novo';
import { useEffect, useState } from 'react';
import { Recados } from './Recados';
import { AoVivo } from './AoVivo';
import { Icon } from '../components/Icon';
import { Confirm, Sheet, TopBar } from '../components/ui';
import { toast } from '../lib/store';
import { supabase } from '../lib/sync';

// Painel de administrador completo (só para e-mails em app_admins; o servidor confirma).

const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');

type Fb = { id: number; created_at: string; kind: string; area: string; message: string; name: string; email: string; team: string; device: string; app_version: string; image: string | null; screen?: string | null; status: string; admin_note: string | null };
const KIND_LABEL: Record<string, string> = { problema: 'Problema', sugestao: 'Sugestão', duvida: 'Dúvida' };
const ST = [['novo', 'Novo'], ['analise', 'Em análise'], ['resolvido', 'Resolvido'], ['arquivado', 'Arquivado']] as const;

/** Tudo o que é preciso para corrigir, num texto só, sem nome nem e-mail da pessoa. */
const paraCorrigir = (f: Fb) => { const p = lerPacote(f.screen); return [`Problema no B2 Rota (envio nº ${f.id}, ${when(f.created_at)})`, `Área: ${f.area} · ${f.device} · versão ${p?.build || f.app_version}`, `Relato: ${f.message}`, p && `Tela: ${p.tela} · rede ${p.rede} · memória ${p.memoria}`, p && 'Exame:\n' + p.exame.map(e => `- [${e.nivel}] ${e.k}: ${e.txt}`).join('\n'), p && 'Últimos passos:\n' + linhas(p.trilha), f.image && '(tem print no painel)', 'Descubra a causa, corrija, teste e publique. Depois escreva a resposta para a pessoa.'].filter(Boolean).join('\n\n'); };
const copiar = async (t: string) => { try { await navigator.clipboard.writeText(t); toast('Copiado. Cole na conversa com o Claude.', 'ok'); } catch { toast('Não consegui copiar.', 'err'); } };
const Diagnostico = ({ f }: { f: Fb }) => { const p = lerPacote(f.screen); if (!p) return null; const r = p.exame.filter(e => e.nivel !== 'ok'); return <details style={{ margin: '6px 0' }}><summary className="small" style={{ cursor: 'pointer', padding: '6px 0' }}>Diagnóstico: {r.length ? r.map(e => e.k).join(', ') : 'nada fora do normal'} · {p.build}</summary><pre className="conv-pre">{p.exame.map(e => `[${e.nivel}] ${e.k}: ${e.txt}`).join('\n')}{'\n\n'}{linhas(p.trilha)}</pre></details>; };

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
          <Diagnostico f={f} />
          {f.image && <a href={f.image} target="_blank" rel="noreferrer"><img src={f.image} alt="Print enviado" style={{ maxHeight: 160, borderRadius: 8, border: '1px solid var(--line)' }} /></a>}
          {f.admin_note && <p className="small fb-reply"><Icon name="bot" size={14} /> {f.admin_note}</p>}
          {open === f.id ? (
            <div className="col" style={{ gap: 6, marginTop: 6 }}>
              <textarea className="input" rows={2} placeholder="Resposta para a pessoa (aparece no app dela)" value={note} onChange={e => setNote(e.target.value)} />
              <div className="row wrap" style={{ gap: 6 }}>{ST.map(([k, l]) => <button key={k} className={'btn sm ' + (k === 'resolvido' ? 'lime' : 'soft')} onClick={() => set(f, k)}>{l}</button>)}<button className="btn ghost sm" onClick={() => setOpen(null)}>Cancelar</button></div>
            </div>
          ) : <div className="row wrap" style={{ gap: 6 }}><button className="btn soft sm" onClick={() => copiar(paraCorrigir(f))}><Icon name="copy" size={16} /> Copiar para corrigir</button><button className="btn ghost sm" onClick={() => { setOpen(f.id); setNote(f.admin_note || ''); }}>Responder</button>{f.status !== 'resolvido' && f.kind === 'problema' && <button className="btn ghost sm" onClick={() => { setOpen(f.id); setNote('Corrigimos! Atualize o app e tente de novo. Obrigado por avisar 💜'); }}>Já corrigi</button>}</div>}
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
  // o mesmo erro em vários celulares conta uma vez só: primeiro os que atingem mais gente
  const g = new Map<string, ErrRow[]>(); list.forEach(e => { const k = e.where_ + ' · ' + e.message.replace(/\d+/g, '#').slice(0, 120); g.set(k, [...(g.get(k) || []), e]); });
  const gr = [...g].map(([k, l]) => ({ k, l, p: new Set(l.map(e => e.email || e.name)).size })).sort((a, b) => b.p - a.p || +new Date(b.l[0].created_at) - +new Date(a.l[0].created_at));
  return (
    <div className="card">
      <h3>Erros nos celulares <span className="chip gray">{gr.length}</span></h3>
      <p className="small muted">O app avisa sozinho quando algo quebra, mesmo se a pessoa não reclamar.</p>
      {!gr.length && <p className="small muted">Nenhum erro registrado.</p>}
      {gr.slice(0, 30).map(({ k, l, p }) => (
        <div key={k} className="fb-row">
          <div className="row between wrap" style={{ gap: 6 }}><b className="small">{l[0].where_} · {l.length}× em {p} {p === 1 ? 'pessoa' : 'pessoas'}</b><span className="tiny muted">último {when(l[0].created_at)}</span></div>
          <p className="small" style={{ margin: '4px 0', fontFamily: 'ui-monospace, monospace', overflowWrap: 'anywhere' }}>{l[0].message}</p>
          {l[0].detail && <details><summary className="small" style={{ cursor: 'pointer', padding: '6px 0' }}>Passos até o erro</summary><pre className="conv-pre">{l[0].detail}</pre></details>}
          <div className="row wrap" style={{ gap: 6 }}><span className="tiny muted grow">{[...new Set(l.map(e => e.name || '—'))].join(', ')}</span><button className="btn soft sm" onClick={() => copiar(`Erro no B2 Rota: ${l[0].where_}\n${l[0].message}\nAconteceu ${l.length} vezes com ${p} pessoa(s). Aparelho: ${l[0].ua}\n\n${l[0].detail || ''}\n\nDescubra a causa, corrija, teste e publique.`)}><Icon name="copy" size={16} /> Copiar para corrigir</button></div>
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

type U = { id: string; email: string; created: string; last_login: string | null; confirmed: boolean; name: string | null; team: string | null; team_id: string | null; blocked: boolean; admin: boolean; records: number; last_sync: string | null; errors: number; build?: string | null; build_at?: string | null };
type T = { id: string; name: string; code: string; created: string; members: string[] | null; deliveries: number; delivered: number; failed: number; records: number; last: string | null };
type Full = {
  users: U[]; teams: T[]; days: { d: string; n: number; ok: number }[];
  totals: { deliveries: number; delivered: number; failed: number; records: number; feedback_open: number; errors_7d: number; reports: number };
  reports: { id: number; created_at: string; kind: string; app_version: string; device: string; n_stops: number; app_km: number | null; app_min: number | null; ext_km: number | null; ext_min: number | null; problems: string[]; comment: string }[];
};
type Tab = 'resumo' | 'vivo' | 'pessoas' | 'equipes' | 'feedback' | 'erros' | 'rotas' | 'exportar' | 'recados';

function csv(rows: Record<string, any>[], file: string) {
  if (!rows.length) return toast('Nada para exportar.', 'info');
  const cols = Object.keys(rows[0]);
  const esc = (v: any) => { const t = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); return /[";\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  const body = '\ufeff' + [cols.join(';'), ...rows.map(r => cols.map(c => esc(r[c])).join(';'))].join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([body], { type: 'text/csv;charset=utf-8' })); a.download = file; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('Arquivo baixado: ' + file, 'ok');
}

function AdminPanel() {
  const [o, setO] = useState<Full | null>(null);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState<Tab>('resumo');
  const [q, setQ] = useState('');
  const [act, setAct] = useState<null | { title: string; text: string; ok: string; danger?: boolean; run: () => Promise<void> }>(null);
  const [edit, setEdit] = useState<null | { title: string; value: string; save: (v: string) => Promise<void> }>(null);
  const [moveUser, setMoveUser] = useState<U | null>(null);
  const load = async () => {
    setErr('');
    const { data, error } = await supabase!.rpc('admin_full').then(x => x, (e: any) => ({ data: null, error: { message: String(e?.message || e) } }));
    if (error) setErr(/function|does not exist|schema cache/i.test(error.message) ? 'Falta ativar a parte nova do painel no servidor (admin2.sql).' : /fetch|network/i.test(error.message) ? 'Sem conexão ao servidor.' : error.message);
    else setO(data as Full);
  };
  useEffect(() => { void load(); }, []);
  alertErr = setErr;

  const userAction = async (u: U, action: string, value?: string) => {
    const { error } = await supabase!.rpc('admin_user_action', { p_user: u.id, p_action: action, p_value: value ?? null });
    if (error) toast(error.message, 'err'); else { toast('Feito ✔', 'ok'); void load(); }
  };
  const teamAction = async (t: T, action: string, value?: string) => {
    const { error } = await supabase!.rpc('admin_team_action', { p_team: t.id, p_action: action, p_value: value ?? null });
    if (error) toast(error.message, 'err'); else { toast('Feito ✔', 'ok'); void load(); }
  };
  const match = (...xs: (string | null | undefined)[]) => !q.trim() || xs.join(' ').toLowerCase().includes(q.trim().toLowerCase());

  const tabs: [Tab, string, string, number?][] = [
    ['resumo', 'bars', 'Resumo'], ['vivo', 'locate', 'Ao vivo'], ['pessoas', 'users', 'Pessoas', o?.users.length], ['equipes', 'box', 'Equipes', o?.teams.length], ['recados', 'send', 'Recados'],
    ['feedback', 'chat', 'Problemas', o?.totals.feedback_open], ['erros', 'alert', 'Erros', o?.totals.errors_7d], ['rotas', 'route', 'Rotas', o?.reports.length], ['exportar', 'download', 'Exportar'],
  ];
  const maxDay = Math.max(1, ...(o?.days || []).map(d => d.n)), nova = useNovo(), [diaSel, setDiaSel] = useState<string | null>(null);
  const abre = (k: Tab) => { setTab(k); setQ(''); scrollTo({ top: 0 }); };
  const hojeIso = new Date().toLocaleDateString('en-CA'), dia = o?.days.find(d => d.d === (diaSel || hojeIso)), velhas = o?.users.filter(u => u.build && u.build !== BUILD && u.last_sync && Date.now() - +new Date(u.last_sync) < 7 * 864e5).length || 0;
  const pede = o ? ([[o.totals.feedback_open, 'feedback', 'chat', o.totals.feedback_open === 1 ? 'pessoa esperando resposta' : 'pessoas esperando resposta'], [o.totals.errors_7d, 'erros', 'alert', o.totals.errors_7d === 1 ? 'erro nos últimos 7 dias' : 'erros nos últimos 7 dias'], [velhas, 'pessoas', 'refresh', velhas === 1 ? 'pessoa com versão antiga' : 'pessoas com versão antiga']] as [number, Tab, string, string][]).filter(x => x[0] > 0) : [];

  return (
    <>
      <TopBar title="Administrador" right={<button className="iconbtn" aria-label="Atualizar" onClick={load}><Icon name="refresh" /></button>} />
      <div className="page adm" style={{ maxWidth: 1100 }}>
        {nova && tab !== 'resumo' && <button className="adn-volta" onClick={() => abre('resumo')}><Icon name="left" size={20} /><b>{tabs.find(t => t[0] === tab)?.[2]}</b></button>}
        {!nova && <div className="adm-tabs hscroll noscroll">
          {tabs.map(([k, ic, l, n]) => <button key={k} className={'adm-tab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}><Icon name={ic as any} size={16} /> {l}{n ? <span className="cnt">{n}</span> : null}</button>)}
        </div>}
        {err && <div className="callout warn"><Icon name="alert" /><p>{err}</p></div>}
        {!o && !err && <div className="skeleton" style={{ height: 240 }} />}

        {o && tab === 'resumo' && nova && (
          <>
            <section className="fin adn rise">
              <span className="fin-r">{diaSel ? `Entregas de ${diaSel.slice(8)}/${diaSel.slice(5, 7)}` : 'Entregas de hoje, todas as equipes'}</span>
              <b className="fin-v num" key={diaSel || 'hoje'}>{dia?.ok || 0}<small> de {dia?.n || 0}</small></b>
              <span className="fin-s">{o.totals.delivered} feitas desde o começo · {o.users.filter(u => u.last_sync && Date.now() - +new Date(u.last_sync) < 864e5).length} de {o.users.length} pessoas ativas hoje</span>
              {o.days.length > 0 && <div className="adn-g">{o.days.slice(-21).map(d => <button key={d.d} aria-pressed={d.d === diaSel} aria-label={`${d.d.slice(8)}/${d.d.slice(5, 7)}: ${d.ok} de ${d.n}`} onClick={() => setDiaSel(d.d === diaSel ? null : d.d)}><i style={{ height: `${Math.max(4, d.n / maxDay * 100)}%` }}><em style={{ height: `${d.n ? d.ok / d.n * 100 : 0}%` }} /></i></button>)}</div>}
            </section>
            {pede.length > 0 ? <div className="ini-avisos">{pede.map(([n, k, ic, t]) => <button key={k + ic} className={k === 'feedback' ? 'warn' : 'info'} onClick={() => abre(k)}><Icon name={ic} size={20} /><span className="grow"><b className="num">{n}</b> {t}</span><Icon name="right" size={16} /></button>)}</div> : <p className="adn-ok"><Icon name="check" size={18} /> Tudo em dia. Ninguém esperando você.</p>}
            <div className="adn-grade">{tabs.filter(t => t[0] !== 'resumo').map(([k, ic, l, n], i) => <button key={k} className="rise" style={{ ['--i' as any]: i }} onClick={() => abre(k)}><Icon name={ic} size={26} /><b>{l}</b>{n ? <span className="num">{n}</span> : null}</button>)}</div>
          </>
        )}
        {o && tab === 'resumo' && !nova && (
          <>
            <div className="adm-kpis">
              {([['Pessoas', o.users.length, `${o.users.filter(u => u.last_sync && Date.now() - +new Date(u.last_sync) < 7 * 864e5).length} ativas na semana`, 'users'],
                ['Equipes', o.teams.length, `${o.teams.filter(t => t.records > 0).length} com dados`, 'box'],
                ['Entregas', o.totals.deliveries, `${o.totals.delivered} feitas · ${o.totals.failed} falharam`, 'check'],
                ['Problemas abertos', o.totals.feedback_open, 'por responder', 'chat'],
                ['Erros (7 dias)', o.totals.errors_7d, 'sincronização e fotos', 'alert'],
                ['Bloqueadas', o.users.filter(u => u.blocked).length, 'contas sem acesso', 'lock']] as const).map(([l, v, h, ic]) => (
                <div key={l} className="card adm-kpi"><span className="badge-ic"><Icon name={ic as any} size={18} /></span><div><b className="num">{v}</b><span className="eyebrow">{l}</span><span className="tiny muted">{h}</span></div></div>
              ))}
            </div>
            <div className="card">
              <h3>Entregas por dia (últimos 30 dias)</h3>
              {!o.days.length ? <p className="small muted">Ainda sem entregas na nuvem.</p> : (
                <div className="adm-chart">{o.days.map(d => (
                  <div key={d.d} className="adm-bar" title={`${d.d}: ${d.n} (${d.ok} feitas)`}>
                    <i style={{ height: `${(d.n / maxDay) * 100}%` }}><em style={{ height: `${d.n ? (d.ok / d.n) * 100 : 0}%` }} /></i>
                    <span>{d.d.slice(8)}</span>
                  </div>))}
                </div>)}
              <p className="tiny muted" style={{ marginTop: 6 }}>Barra clara = entregas do dia · parte verde = feitas.</p>
            </div>
          </>
        )}

        {o && (tab === 'pessoas' || tab === 'equipes') && <div className="input-wrap"><Icon name="search" size={18} /><input className="input" placeholder="Procurar nome, e-mail ou equipe" value={q} onChange={e => setQ(e.target.value)} /></div>}

        {o && tab === 'pessoas' && (
          <div className="adm-list">
            {o.users.filter(u => match(u.name, u.email, u.team)).map(u => (
              <div key={u.id} className={'card adm-item' + (u.blocked ? ' blocked' : '')}>
                <div className="row between wrap" style={{ gap: 6 }}>
                  <div style={{ minWidth: 0 }}>
                    <b>{u.name || 'Sem nome'}</b> {u.admin && <span className="chip lime">admin</span>} {u.blocked && <span className="chip warn">bloqueada</span>} {!u.confirmed && <span className="chip gray">e-mail por confirmar</span>}
                    <div className="small muted" style={{ overflowWrap: 'anywhere' }}>{u.email}</div>
                  </div>
                </div>
                <div className="adm-meta">
                  <span><Icon name="box" size={14} /> {u.team || 'sem equipe'}</span>
                  <span><Icon name="layers" size={14} /> {u.records} registros</span>
                  <span><Icon name="clock" size={14} /> login {when(u.last_login)}</span>
                  <span><Icon name="cloud" size={14} /> sincronizou {when(u.last_sync)}</span>
                  <span style={u.build === BUILD ? { color: 'var(--good)' } : undefined}><Icon name="refresh" size={14} /> {u.build === BUILD ? 'versão mais recente' : u.build ? `versão de ${when(u.build_at ?? null)}` : 'versão desconhecida'}</span>
                  {u.errors > 0 && <span style={{ color: 'var(--warn)' }}><Icon name="alert" size={14} /> {u.errors} erros</span>}
                  <span><Icon name="calendar" size={14} /> criada {when(u.created)}</span>
                </div>
                <div className="adm-actions">
                  <button className="btn soft sm" onClick={() => setEdit({ title: 'Nome de ' + u.email, value: u.name || '', save: v => userAction(u, 'rename', v) })}><Icon name="edit" size={14} /> Nome</button>
                  <button className="btn soft sm" onClick={() => setMoveUser(u)}><Icon name="users" size={14} /> Equipe</button>
                  {!u.admin && (u.blocked
                    ? <button className="btn soft sm" onClick={() => userAction(u, 'unblock')}><Icon name="check" size={14} /> Desbloquear</button>
                    : <button className="btn line sm" onClick={() => setAct({ title: 'Bloquear conta?', text: `${u.email} deixa de conseguir ver e enviar dados. Pode desbloquear quando quiser.`, ok: 'Bloquear', run: () => userAction(u, 'block') })}><Icon name="lock" size={14} /> Bloquear</button>)}
                  {!u.admin && <button className="btn line sm danger-text" onClick={() => setAct({ title: 'Apagar conta?', text: `Apaga a conta ${u.email} para sempre. Os registros da equipe ficam. Não dá para desfazer.`, ok: 'Apagar conta', danger: true, run: () => userAction(u, 'delete') })}><Icon name="x" size={14} /> Apagar</button>}
                </div>
              </div>
            ))}
          </div>
        )}

        {o && tab === 'equipes' && (
          <div className="adm-list">
            {o.teams.filter(t => match(t.name, (t.members || []).join(' '), t.code)).map(t => (
              <div key={t.id} className="card adm-item">
                <div className="row between wrap" style={{ gap: 6 }}><b>{t.name}</b><span className="chip gray">código {t.code}</span></div>
                <div className="small muted">{(t.members || []).join(', ') || 'sem pessoas'}</div>
                <div className="adm-meta">
                  <span><Icon name="box" size={14} /> {t.deliveries} entregas</span>
                  <span style={{ color: 'var(--good)' }}><Icon name="check" size={14} /> {t.delivered} feitas</span>
                  <span><Icon name="x" size={14} /> {t.failed} falharam</span>
                  <span><Icon name="layers" size={14} /> {t.records} registros</span>
                  <span><Icon name="clock" size={14} /> última atividade {when(t.last)}</span>
                </div>
                <div className="adm-actions">
                  <button className="btn soft sm" onClick={() => setEdit({ title: 'Nome da equipe', value: t.name, save: v => teamAction(t, 'rename', v) })}><Icon name="edit" size={14} /> Renomear</button>
                  <button className="btn line sm danger-text" onClick={() => setAct({ title: 'Apagar equipe?', text: `Apaga "${t.name}" e os ${t.records} registros dela (entregas, despesas…). As pessoas ficam sem equipe. Não dá para desfazer.`, ok: 'Apagar equipe', danger: true, run: () => teamAction(t, 'delete') })}><Icon name="x" size={14} /> Apagar</button>
                </div>
              </div>
            ))}
          </div>
        )}

        {o && tab === 'vivo' && <AoVivo users={o.users} />}
        {o && tab === 'recados' && <Recados users={o.users} teams={o.teams} />}
        {o && tab === 'feedback' && <FeedbackAdmin />}
        {o && tab === 'erros' && <ErrorsAdmin />}

        {o && tab === 'rotas' && (
          <div className="adm-list">
            {!o.reports.length && <p className="small muted">Ainda sem relatórios de rota.</p>}
            {o.reports.map(r => (
              <div key={r.id} className="card adm-item">
                <div className="row between wrap"><span><span className={'chip ' + (r.kind === 'manual' ? 'lime' : 'gray')}>{r.kind === 'manual' ? 'reportado' : 'automático'}</span> <b>{r.n_stops} paradas</b></span><span className="tiny muted">{when(r.created_at)} · {r.device}</span></div>
                <div className="adm-meta">
                  <span>App: {r.app_km ?? '—'} km · {r.app_min != null ? Math.round(r.app_min) : '—'} min</span>
                  <span>Geoapify: {r.ext_km ?? '—'} km · {r.ext_min != null ? Math.round(r.ext_min) : '—'} min</span>
                </div>
                {([...(r.problems || []), r.comment].filter(Boolean).length > 0) && <p className="small" style={{ margin: 0 }}>{[...(r.problems || []), r.comment].filter(Boolean).join(' · ')}</p>}
              </div>
            ))}
          </div>
        )}

        {o && tab === 'exportar' && <ExportTab o={o} />}
      </div>

      {act && <Confirm open={!!act} title={act.title} text={act.text} ok={act.ok} danger={act.danger} onOk={() => void act.run()} onClose={() => setAct(null)} />}
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit?.title || ''}>
        {edit && <EditValue value={edit.value} onSave={async v => { await edit.save(v); setEdit(null); }} />}
      </Sheet>
      <Sheet open={!!moveUser} onClose={() => setMoveUser(null)} title={'Equipe de ' + (moveUser?.name || moveUser?.email || '')}>
        {moveUser && o && (
          <div className="list">
            {o.teams.map(t => <button key={t.id} className="li" disabled={t.id === moveUser.team_id} onClick={async () => { await userAction(moveUser, 'move_team', t.id); setMoveUser(null); }}><span className="badge-ic"><Icon name="box" size={16} /></span><span className="t grow">{t.name}</span>{t.id === moveUser.team_id && <span className="chip gray">atual</span>}</button>)}
            {moveUser.team_id && <button className="li" onClick={async () => { await userAction(moveUser, 'remove_team'); setMoveUser(null); }}><span className="badge-ic"><Icon name="x" size={16} /></span><span className="t">Tirar da equipe</span></button>}
          </div>
        )}
      </Sheet>
    </>
  );
}

function EditValue({ value, onSave }: { value: string; onSave: (v: string) => Promise<void> }) {
  const [v, setV] = useState(value);
  return <div className="col"><input className="input" autoFocus value={v} onChange={e => setV(e.target.value)} /><button className="btn lime block" disabled={!v.trim()} onClick={() => void onSave(v.trim())}>Salvar</button></div>;
}

function ExportTab({ o }: { o: Full }) {
  const [from, setFrom] = useState(new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10));
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const exportDeliveries = async () => {
    const { data, error } = await supabase!.rpc('admin_export_deliveries', { p_from: from, p_to: to });
    if (error) return toast(error.message, 'err');
    csv((data as any[]) || [], `entregas_${from}_a_${to}.csv`);
  };
  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="card col">
        <h3>Entregas de todas as equipes</h3>
        <div className="row wrap" style={{ gap: 8 }}>
          <label className="field grow"><span className="lbl">De</span><input className="input" type="date" value={from} onChange={e => setFrom(e.target.value)} /></label>
          <label className="field grow"><span className="lbl">Até</span><input className="input" type="date" value={to} onChange={e => setTo(e.target.value)} /></label>
        </div>
        <button className="btn lime block" onClick={exportDeliveries}><Icon name="download" size={18} /> Baixar entregas (CSV)</button>
      </div>
      <div className="card col">
        <h3>Outras listas</h3>
        <button className="btn soft block" onClick={() => csv(o.users.map(u => ({ nome: u.name, email: u.email, equipe: u.team, criada: u.created, ultimo_login: u.last_login, ultima_sincronizacao: u.last_sync, registos: u.records, erros: u.errors, versao: u.build || '', bloqueada: u.blocked ? 'sim' : 'não' })), 'pessoas.csv')}><Icon name="users" size={18} /> Pessoas (CSV)</button>
        <button className="btn soft block" onClick={() => csv(o.teams.map(t => ({ equipe: t.name, codigo: t.code, pessoas: (t.members || []).join(', '), entregas: t.deliveries, feitas: t.delivered, falharam: t.failed, registos: t.records, ultima_atividade: t.last })), 'equipes.csv')}><Icon name="box" size={18} /> Equipes (CSV)</button>
        <button className="btn soft block" onClick={() => csv(o.reports.map(r => ({ data: r.created_at, tipo: r.kind, paradas: r.n_stops, app_km: r.app_km, app_min: r.app_min, geoapify_km: r.ext_km, geoapify_min: r.ext_min, problemas: (r.problems || []).join(', '), comentario: r.comment, aparelho: r.device, versao: r.app_version })), 'relatorios_rota.csv')}><Icon name="route" size={18} /> Relatórios de rota (CSV)</button>
        <p className="tiny muted">Os arquivos abrem no Excel ou no Google Sheets.</p>
      </div>
    </div>
  );
}
