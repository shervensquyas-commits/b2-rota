import { lazy } from 'react';

// Depois de uma atualização, a versão antiga pode pedir ficheiros que já não existem:
// em vez de ecrã preto, recarrega uma vez para apanhar a versão nova.
export function lazyRetry<P>(load: () => Promise<{ default: React.ComponentType<P> }>) {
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
