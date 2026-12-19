import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import VerRota from './screens/VerRota';
import Confirmado from './screens/Confirmado';
import './styles.css';
import { toast } from './lib/store';
import { listenInstall } from './components/InstallBanner';
listenInstall();

// volta do e-mail de confirmação: ?confirmado=1 (o Supabase junta #access_token=… ou #error=…)
const confirmView = (() => {
  const q = new URLSearchParams(location.search); const hp = new URLSearchParams(location.hash.replace(/^#/, ''));
  if (!q.has('confirmado') && hp.get('type') !== 'signup' && !hp.get('error_code')) return null;
  return { error: hp.get('error_code') || hp.get('error') || q.get('error_code') || undefined };
})();

// link de rota partilhada: página só de leitura, sem login
function Root() {
  return confirmView ? <Confirmado error={confirmView.error || undefined} /> : <MainRoot />;
}
function MainRoot() {
  const [h, setH] = React.useState(location.hash);
  React.useEffect(() => { const f = () => setH(location.hash); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const m = h.match(/^#ver-rota\/(.+)$/);
  return m ? <VerRota code={m[1]} /> : <App />;
}
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><Root /></React.StrictMode>);

// Atualizações sem derrubar o app: a nova versão baixa em segundo plano
// e só entra quando a pessoa toca em "Atualizar" (nada se perde a meio de uma rota).
const update = registerSW({
  onNeedRefresh() { toast('Há uma versão nova do B2 Rota.', 'info', { label: 'Atualizar', run: () => update(true) }); },
  onRegisteredSW(_url, reg) { if (reg) setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000); },
});

// acesso para diagnóstico na consola (suporte)
import('./lib/db').then(async m => { const sy = await import('./lib/sync'); (window as any).__b2 = { db: m.db, save: m.save, setSession: m.setSession, migrateLocalTo: sy.migrateLocalTo }; });
