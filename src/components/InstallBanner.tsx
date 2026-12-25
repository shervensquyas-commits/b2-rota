import { icone } from '../lib/season';
import { useEffect, useState } from 'react';
import { Icon } from './Icon';

// O Chrome dispara "beforeinstallprompt" logo ao abrir: guardamos cedo (main.tsx chama listenInstall).
let deferred: any = null;
const subs = new Set<() => void>();
export function listenInstall() {
  window.addEventListener('beforeinstallprompt', (e: any) => { e.preventDefault(); deferred = e; subs.forEach(f => f()); });
  window.addEventListener('appinstalled', () => { deferred = null; try { localStorage.setItem('b2-installed', '1'); } catch { /* */ } subs.forEach(f => f()); });
}

const isStandalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// celular/tablet: ecrã tátil e sem rato. No notebook/computador não aparece.
export const isMobile = () => /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent) || (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches);

// usado também no Perfil: o evento do Chrome chega cedo, por isso fica guardado aqui
export function useInstall() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force(x => x + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return {
    installed: isStandalone(),
    ready: !!deferred,
    ios: isIOS(),
    prompt: async () => {
      if (!deferred) return false;
      deferred.prompt();
      const r = await deferred.userChoice.catch(() => null);
      deferred = null; subs.forEach(f => f());
      return r?.outcome === 'accepted';
    },
  };
}

export function InstallBanner() {
  const [, force] = useState(0);
  const [hidden, setHidden] = useState(() => { try { return Number(localStorage.getItem('b2-install-later') || 0) > Date.now(); } catch { return false; } });
  const [iosHelp, setIosHelp] = useState(false);
  useEffect(() => { const f = () => force(x => x + 1); subs.add(f); return () => { subs.delete(f); }; }, []);

  if (hidden || isStandalone() || !isMobile()) return null;
  const ios = isIOS();
  if (!ios && !deferred) return null; // Android ainda não está pronto para instalar (ou já instalado)

  const later = () => { try { localStorage.setItem('b2-install-later', String(Date.now() + 2 * 86400000)); } catch { /* */ } setHidden(true); };
  const install = async () => {
    if (ios) { setIosHelp(true); return; }
    deferred.prompt();
    const r = await deferred.userChoice.catch(() => null);
    deferred = null; force(x => x + 1);
    if (r?.outcome !== 'accepted') later();
  };

  return (
    <div className="install-banner" role="dialog" aria-label="Instalar o B2 Rota">
      <img src={icone()} alt="" />
      <div className="grow" style={{ minWidth: 0 }}>
        <b>Instale o B2 Rota</b>
        {iosHelp
          ? <p>Toque em <span className="ios-share"><Icon name="upload" size={14} /></span> <b>Compartilhar</b> e depois em <b>“Adicionar à Tela de Início”</b>.</p>
          : <p>Fica com ícone no celular, abre em tela cheia e funciona sem internet.</p>}
      </div>
      <div className="col" style={{ gap: 6, flex: 'none' }}>
        {!iosHelp && <button className="btn lime sm" onClick={install}><Icon name="download" size={16} /> Instalar</button>}
        <button className="btn ghost sm" style={{ color: '#d9ccff' }} onClick={later}>{iosHelp ? 'Fechar' : 'Agora não'}</button>
      </div>
    </div>
  );
}
