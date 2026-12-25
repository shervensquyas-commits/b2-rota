import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import VerRota from './screens/VerRota';
import Confirmado from './screens/Confirmado';
import './styles.css';
import './leve.css';
import { vigia } from './lib/leve';
import { toast } from './lib/store';
import { liveEvent } from './lib/live';
import { startUpdates } from './lib/version';
import { startDiag } from './lib/diag';
import { listenInstall } from './components/InstallBanner';
listenInstall();
startDiag();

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

// Atualização automática: ver lib/version.ts
startUpdates();

// acesso para diagnóstico na consola (suporte)
import('./lib/db').then(async m => { (window as any).__b2 = { db: m.db, save: m.save, setSession: m.setSession, botSay: (await import('./lib/botSay')).botSay }; });

vigia(() => { liveEvent('leve'); toast('Seu celular estava travando. Liguei o modo leve para ficar mais rápido.', 'info'); });

// peças pesadas: só depois de o app estar na tela
setTimeout(() => { void import('./components/MapView').then(m => m.adiantaMapa()); void import('./components/Abertura').then(m => m.guardaFilme()); }, 4000);
