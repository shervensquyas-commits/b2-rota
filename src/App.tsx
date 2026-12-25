import { quebrou } from './lib/diag';
import { MusicaNatal } from './components/MusicaNatal';
import { GarageVisualProvider, DailyGoalBar } from './components/DailyGoalBar';
import { LiveBar } from './components/LiveBar';
import type React from 'react';
import { Component, type ReactNode, useEffect, useRef, useState, lazy, Suspense } from 'react';
import { geocodeMissing, revalidateGeo } from './lib/geoFix';
import { flushReports } from './lib/report';
import { flushFeedback } from './lib/feedback';
import { db, getSession, loadSession, sessionRev, setSession, type Session } from './lib/db';
import { cloudReady, cloudSession, confirmMigration, initSync, migrationOffer, signOut, stopRealtime, supabase, onSync, startRealtime, syncNow, wantsMigration, type MigrationOffer, type SyncState } from './lib/sync';
import { applyTheme, go, toast, useData, useOnline, useRoute, useSession } from './lib/store';
import { Abertura } from './components/Abertura';
import { useNovo } from './novo/novo';
import { Barra } from './novo/Barra';
import './novo/novo.css';
import { Login, Splash, TeamSetup, Welcome } from './screens/Auth';
import { Onboarding } from './screens/Onboarding';
import { Icon } from './components/Icon';
import { Confirm, Toasts, avatarFor } from './components/ui';
import { Assistant } from './components/Assistant';
import { Noel } from './components/Noel';
import { BotNotice, MaintBar, Messages, UpdatingScreen } from './components/BotNotice';
import { PreviewBar } from './components/Festa';
import { startSeasons, useSeason, icone } from './lib/season';
import { NewsAuto, UpdateBar } from './components/News';
import { markNewsSeen, reportVersion } from './lib/version';
import { InstallBanner } from './components/InstallBanner';
import { Replies } from './components/Replies';
import { LiveRoute } from './components/LiveRoute';
import { MascotFX } from './components/MascotFX';
import { Home } from './screens/Home';
import { Entregas } from './screens/Entregas';
import { Financeiro } from './screens/Financeiro';
import { Perfil } from './screens/Perfil';
import { Plano } from './screens/Plano';
import { Historico } from './screens/Historico';
import { Relatorio } from './screens/Relatorio';
import { startReminderLoop } from './lib/notify';
import { autoFuel } from './lib/fuelAuto';

// Depois de uma atualização, a versão antiga pode pedir ficheiros que já não existem:
// em vez de ecrã preto, recarrega uma vez para apanhar a versão nova.
function lazyRetry<P>(load: () => Promise<{ default: React.ComponentType<P> }>) {
  return lazy(() => load().then(m => { try { sessionStorage.removeItem('b2-chunk-reload'); } catch { /* */ } return m; }).catch(async (e) => {
    let tried = false; try { tried = sessionStorage.getItem('b2-chunk-reload') === '1'; sessionStorage.setItem('b2-chunk-reload', '1'); } catch { /* */ }
    if (!tried) {
      try { for (const r of await navigator.serviceWorker?.getRegistrations?.() || []) await r.update(); } catch { /* */ }
      location.reload();
      return new Promise<{ default: React.ComponentType<P> }>(() => {});
    }
    throw e;
  }));
}
const Rotas = lazyRetry(() => import('./screens/Rotas'));
const Carro = lazyRetry(() => import('./screens/Carro'));
const Admin = lazyRetry(() => import('./screens/Admin'));

const NAV = [
  { k: 'inicio', l: 'Início', i: 'home' },
  { k: 'rotas', l: 'Rotas', i: 'pin' },
  { k: 'entregas', l: 'Entregas', i: 'box' },
  { k: 'financeiro', l: 'Financeiro', i: 'dollar' },
  { k: 'perfil', l: 'Perfil', i: 'user' },
];
const SIDE_EXTRA = [
  { k: 'plano', l: 'Plano do dia', i: 'calendar' },
  { k: 'historico', l: 'Histórico', i: 'chart' },
  { k: 'carro', l: 'Garagem 3D', i: 'car' },
  { k: 'relatorio', l: 'Relatório', i: 'file' },
];

startSeasons(); // antes de desenhar: a abertura precisa saber a época
export default function App() { return <><Miolo /><Abertura /></>; }
function Miolo() {
  const [boot, setBoot] = useState(true);
  const session = useSession();
  const [welcome, setWelcome] = useState(false);

  useEffect(() => {
    applyTheme();
    initSync();
    (async () => {
      let s = await loadSession();
      // veio do link de confirmação (ou entrou noutra aba): já há sessão na nuvem, entra direto
      if (!s && cloudReady && navigator.onLine) {
        try {
          const fresh = await cloudSession();
          if (fresh) {
            let pn = ''; try { pn = localStorage.getItem('b2-pending-name') || ''; } catch { /* */ }
            s = { ...fresh, name: fresh.name || pn || (fresh.email || '').split('@')[0] };
            await setSession(s);
          }
        } catch { /* sem rede */ }
      }
      if (cloudReady && s?.mode === 'cloud' && navigator.onLine) {
        const rev = sessionRev();
        try {
          const fresh = await cloudSession();
          if (rev !== sessionRev()) { /* outra aba já mudou a conta: vale a de lá */ }
          else if (!fresh) { await setSession(null); s = null; }
          else if (fresh.userId !== s.userId) await setSession({ ...fresh, name: fresh.name || (fresh.email || '').split('@')[0] });
          else if (fresh.teamId && (fresh.teamId !== s.teamId || fresh.inviteCode !== s.inviteCode)) await setSession({ ...s, ...fresh, name: fresh.name || s.name });
        } catch { /* offline: segue com a sessão guardada */ }
      }
      setBoot(false);
    })();
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const f = () => applyTheme();
    mq.addEventListener?.('change', f);
    return () => mq.removeEventListener?.('change', f);
  }, []);

  useEffect(() => {
    if (!session?.teamId) return;
    void syncNow(); startRealtime();
    return () => stopRealtime();
  }, [session?.teamId, session?.userId]);
  // dados "só neste aparelho": só passam para a conta se quem pediu confirmar aqui
  const [offer, setOffer] = useState<MigrationOffer | null>(null);
  useEffect(() => {
    let live = true; setOffer(null);
    void migrationOffer().then(o => { if (live) setOffer(o); }, () => {});
    return () => { live = false; };
  }, [session?.mode, session?.teamId, session?.userId]);
  const moveLocalData = async (o: MigrationOffer) => {
    try { const n = await confirmMigration(o); toast(`${n} registros deste celular passaram para a conta. ☁️`, 'ok'); }
    catch (e: any) { toast(String(e?.message || e), 'err'); }
  };

  const [upgrading, setUpgrading] = useState(false);
  useEffect(() => { if (!session) void wantsMigration().then(setUpgrading); }, [session]);

  const afterLogin = async (s: Session) => {
    if (s.mode === 'cloud' && !s.teamId) { await setSession(s); return; }
    await setSession(s);
    if (s.mode === 'cloud' && s.teamId) void syncNow();
    // depois de entrar, abre sempre no Início
    try { history.replaceState(null, '', location.pathname); dispatchEvent(new HashChangeEvent('hashchange')); } catch { /* */ }
    const seen = await db.meta.get('welcome:' + s.name);
    if (!seen) setWelcome(true);
  };

  if (boot) return <Splash />;
  if (!session) return <><Login onDone={afterLogin} upgrading={upgrading} /><InstallBanner /><Toasts /></>;
  if (session.mode === 'cloud' && !session.teamId) return <TeamSetup session={session} onDone={afterLogin} />;
  return (
    <>
      <Main key={session.mode + session.userId + session.teamId} />
      {offer && <Confirm open onClose={() => setOffer(null)} title="Passar os dados para a conta?" ok="Passar"
        text={`Há ${offer.count} registros de ${offer.from} salvos só neste aparelho. Passam para a conta ${offer.email}${offer.teamName ? `, equipe ${offer.teamName}` : ''}, e toda a equipe os vê. Se cancelar, continuam salvos aqui, sem aparecer nesta conta.`}
        onOk={() => void moveLocalData(offer)} />}
      {welcome && <Welcome name={session.name} onClose={() => { setWelcome(false); void db.meta.put({ key: 'welcome:' + session.name, value: Date.now() }); }} />}
    </>
  );
}

function Main() {
  useSeason();
  const nova = useNovo();
  const data = useData();
  const route = useRoute();
  const session = useSession()!;
  const [sync, setSync] = useState<SyncState>();
  useEffect(() => onSync(setSync), []);
  useEffect(() => startReminderLoop(), []);
  // o painel de administrador só existe para a conta de administrador (o servidor confirma)
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    setIsAdmin(false);
    if (session.mode !== 'cloud' || !supabase) return;
    // conta bloqueada pelo administrador: sai e avisa
    supabase.rpc('am_i_blocked').then(async ({ data }) => { if (data === true) { toast('Esta conta foi bloqueada. Fale com o suporte do B2 Rota.', 'err'); await signOut(); } }, () => {});
    supabase.rpc('is_app_admin').then(({ data }) => {
      const yes = data === true; setIsAdmin(yes);
      // o administrador abre direto no painel (uma vez por abertura do app)
      if (yes && (!location.hash || location.hash === '#inicio')) { try { if (!sessionStorage.getItem('b2-admin-landed')) { sessionStorage.setItem('b2-admin-landed', '1'); go('admin'); } } catch { go('admin'); } }
    }, () => setIsAdmin(false));
  }, [session.userId]);
  const online = useOnline();
  useEffect(() => { if (data.ready) void revalidateGeo(data.deliveries).catch(() => {}); }, [data.ready]);
  // entregas sem ponto no mapa: localiza todas em segundo plano
  const dataRef = useRef(data); dataRef.current = data;
  const missingCount = data.deliveries.filter(d => d.status === 'pendente' && d.lat == null && d.street).length;
  useEffect(() => { if (data.ready && missingCount) void geocodeMissing(() => dataRef.current.deliveries); }, [data.ready, missingCount]);
  useEffect(() => { void flushReports(); void flushFeedback(); }, []);
  useEffect(() => { if (session.mode === 'cloud') void reportVersion().catch(() => {}); }, [session.userId]);
  // conta acabada de criar: não precisa do aviso de novidades
  useEffect(() => { if (data.ready && !data.settings.onboarded) markNewsSeen(); }, [data.ready, data.settings.onboarded]);
  useEffect(() => { const on = () => { void geocodeMissing(() => dataRef.current.deliveries); void flushReports(); void flushFeedback(); }; addEventListener('online', on); return () => removeEventListener('online', on); }, []);
  useEffect(() => { if (data.ready && data.settings.onboarded) void autoFuel(data.settings, data.vehicle); }, [data.ready, data.settings.onboarded, data.vehicle?.fuel]);

  if (!data.ready) return <Splash text="Abrindo os seus dados…" />;
  if (!data.settings.onboarded) return <><Onboarding data={data} /><Toasts /></>;

  const screen = route.screen;
  const props = { data, route };
  let el: JSX.Element;
  switch (screen) {
    case 'rotas': el = <Rotas {...props} />; break;
    case 'entregas': el = <Entregas {...props} />; break;
    case 'financeiro': el = <Financeiro {...props} />; break;
    case 'perfil': el = <Perfil {...props} sync={sync} />; break;
    case 'plano': el = <Plano {...props} />; break;
    case 'historico': el = <Historico {...props} />; break;
    case 'carro': el = <Carro {...props} />; break;
    case 'relatorio': el = <Relatorio {...props} />; break;
    case 'admin': el = isAdmin ? <Admin /> : <Home {...props} sync={sync} />; break;
    default: el = <Home {...props} sync={sync} />;
  }
  const showGoal = (screen === 'entregas' && !route.sub) || (screen === 'rotas' && !route.sub);
  const visualScope = session.teamId + ':' + session.userId;
  const active = NAV.some(n => n.k === screen) ? screen : SIDE_EXTRA.some(n => n.k === screen) ? screen : 'inicio';
  return (
    <GarageVisualProvider key={visualScope} scope={visualScope} data={data}><div className="shell">
      <nav className="sidenav" aria-label="Menu">
        <div className="brand-row"><img src={icone()} alt="" /><div className="wordmark"><b>B2 </b><i>Rota</i></div></div>
        {NAV.map(n => <a key={n.k} href={'#' + n.k} className={active === n.k ? 'on' : ''}><Icon name={n.i} size={20} /> {n.l}</a>)}
        <div className="sep" />
        {SIDE_EXTRA.map(n => <a key={n.k} href={'#' + n.k} className={active === n.k ? 'on' : ''}><Icon name={n.i} size={20} /> <span>{n.l}</span></a>)}
        {isAdmin && <a href="#admin" className={screen === 'admin' ? 'on' : ''}><Icon name="bars" size={20} /> <span>Administrador</span></a>}
        <div className="foot">
          <img src={avatarFor(session.name)} alt="" />
          <div className="col" style={{ gap: 0 }}><b style={{ color: '#fff' }}>{session.name}</b><span className="tiny" style={{ color: '#bfaef0' }}>{syncLabel(sync)}</span></div>
        </div>
      </nav>
      <main className="main">
        <UpdateBar /><MaintBar /><PreviewBar /><LiveBar key={session.userId} uid={session.userId} data={data} pending={sync?.pending || 0} />
        {!online && (nova ? <div className={'sem-net' + (screen === 'rotas' ? ' mapa' : '')} role="status"><Icon name="wifiOff" size={14} /> Sem internet · tudo salvo</div> : <div className="offline-bar" role="status"><Icon name="wifiOff" size={14} /> Modo offline · tudo fica salvo e sincroniza quando a internet voltar{sync?.pending ? ` (${sync.pending} por enviar)` : ''}</div>)}
        {showGoal && !nova && <DailyGoalBar />}
        <ScreenGuard key={screen}><Suspense fallback={<div className="page"><div className="skeleton" style={{ height: 300 }} /></div>}>{el}</Suspense></ScreenGuard>
      </main>
      {nova ? (route.path === 'rotas/nav' ? null : <Barra itens={NAV} ativo={({ plano: 'financeiro', historico: 'financeiro', relatorio: 'financeiro', carro: 'perfil' } as Record<string, string>)[screen] || active} data={data} />) : <nav className="bottomnav" aria-label="Menu principal">
        {NAV.map(n => (
          <a key={n.k} href={'#' + n.k} className={active === n.k ? 'on' : ''} onClick={e => { if (active === n.k) { e.preventDefault(); go(n.k); window.scrollTo({ top: 0, behavior: 'smooth' }); } }}>
            <Icon name={n.i} size={22} /> {n.l}
          </a>
        ))}
      </nav>}
      {(nova ? route.path !== 'rotas/nav' : !(route.path === 'rotas/nav' || route.sub === 'nova' || route.sub === 'editar' || route.sub === 'lista')) && <Assistant />}
      <InstallBanner />
      <MascotFX data={data} />
      <BotNotice sync={sync} /><Messages />
      <Noel name={session.name} hold={route.path === 'rotas/nav' || screen === 'admin'} /><UpdatingScreen />
      <MusicaNatal tela={route.path || 'inicio'} />
      <LiveRoute data={data} nav={route.path === 'rotas/nav'} />
      <Replies hold={route.path === 'rotas/nav' || screen === 'admin'} />
      <NewsAuto hold={route.path === 'rotas/nav' || screen === 'admin'} />
      <Toasts />
    </div></GarageVisualProvider>
  );
}

export function syncLabel(s?: SyncState) {
  if (!s || s.status === 'off' || getSession()?.mode === 'local') return s?.held ? `Só neste aparelho · ${s.held} à parte` : 'Só neste aparelho';
  if (s.status === 'offline') return s.pending ? `Offline · ${s.pending} por enviar` : 'Offline';
  if (s.status === 'syncing') return 'Sincronizando…';
  if (s.status === 'error') return 'Erro ao sincronizar';
  if (s.conflicts) return `${s.conflicts} em conflito · reveja`;
  if (s.failed) return `${s.pending} por enviar · ${s.failed} com erro`;
  return s.pending ? `${s.pending} por enviar` : s.held ? `Sincronizado · ${s.held} à parte` : 'Sincronizado';
}

// Se um ecrã falhar, mostra uma mensagem com botão em vez de ficar tudo preto
class ScreenGuard extends Component<{ children: ReactNode }, { err: boolean }> {
  state = { err: false };
  static getDerivedStateFromError() { return { err: true }; }
  componentDidCatch(e: unknown) { console.error('Ecrã falhou', e); quebrou('tela', e); }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="page"><div className="card col" style={{ alignItems: 'center', textAlign: 'center' }}>
        <h3>Esta parte não abriu</h3>
        <p className="small muted">Pode ser uma versão nova do app a chegar. Toque para recarregar.</p>
        <button className="btn lime block" onClick={() => location.reload()}>Recarregar</button>
        <button className="btn ghost block" onClick={() => { try { sessionStorage.setItem('b2-conta', 'trava'); } catch { /* */ } location.hash = 'perfil/ajuda'; location.reload(); }}>Aconteceu de novo? Me conta</button>
      </div></div>
    );
  }
}
