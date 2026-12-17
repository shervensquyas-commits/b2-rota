import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { geoPerm, locateNow, type Perm } from '../lib/device';
import { askNotif, notifPermission } from '../lib/notify';
import { speak } from '../lib/nav';
import { toast } from '../lib/store';

// Um toque para dar ao app: localização (clima, mapa, navegação), notificações e voz.
export function PermsCard() {
  const [geo, setGeo] = useState<Perm>('prompt');
  const [notif, setNotif] = useState(notifPermission());
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem('b2-perms-ok') === '1'; } catch { return false; } });
  useEffect(() => { geoPerm().then(setGeo); }, []);
  const geoOk = geo === 'granted' || geo === 'unsupported';
  const notifOk = notif === 'granted' || notif === 'unsupported';
  if (hidden || (geoOk && notifOk)) return null;
  const denied = geo === 'denied' || notif === 'denied';

  const allow = async () => {
    const here = await locateNow(15000);
    setGeo(await geoPerm());
    const n = await askNotif();
    setNotif(n as any);
    try { localStorage.setItem('b2-voz', '1'); } catch { /* */ }
    speak(here?.city ? `Tudo pronto! Estou a ver o clima de ${here.city} e vou avisar quando precisar.` : 'Tudo pronto! Vou avisar do clima e das entregas.');
    if (here && n === 'granted') { toast('Localização e avisos ativados ✔'); try { localStorage.setItem('b2-perms-ok', '1'); } catch { /* */ } }
  };

  return (
    <div className="card perm-card" style={{ borderColor: 'var(--lime-600)' }}>
      <span className="badge-ic" style={{ background: 'var(--lime)', color: 'var(--lime-ink)' }}><Icon name="locate" /></span>
      <div className="grow" style={{ minWidth: 0 }}>
        <h3>Ativar localização e avisos</h3>
        <p className="small muted">
          {denied
            ? 'Foi recusado antes. Ative nas definições do telemóvel: Definições → Apps/Safari → B2 Rota → Localização e Notificações.'
            : 'O clima, o mapa e a navegação usam onde vocês estão. Os avisos dizem se é bom dia para entregas, se vem chuva e lembram do plano.'}
        </p>
        <div className="row wrap" style={{ marginTop: 8, gap: 6 }}>
          {!geoOk && <span className="chip gray"><Icon name="pin" size={12} /> Localização</span>}
          {!notifOk && <span className="chip gray"><Icon name="bell" size={12} /> Notificações</span>}
        </div>
        <div className="row wrap" style={{ gap: 8, marginTop: 12 }}>
          {!denied && <button className="btn lime sm" onClick={allow}>Permitir</button>}
          <button className="btn ghost sm" onClick={() => { setHidden(true); try { localStorage.setItem('b2-perms-ok', '1'); } catch { /* */ } }}>Agora não</button>
        </div>
      </div>
    </div>
  );
}
