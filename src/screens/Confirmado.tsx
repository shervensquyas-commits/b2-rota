import { useEffect } from 'react';
import { Icon } from '../components/Icon';

// Página que abre quando a pessoa toca no link do e-mail de confirmação.
// O link é aberto no navegador, não no app instalado: por isso mandamos voltar ao app e entrar.
export default function Confirmado({ error }: { error?: string }) {
  const expired = !!error;
  const open = () => { history.replaceState(null, '', '/'); location.reload(); };
  // confirmado: a sessão já vem no link, por isso entra logo no app
  useEffect(() => { if (!expired) { const t = setTimeout(open, 1800); return () => clearTimeout(t); } }, []);
  return (
    <div className="auth">
      <div className="auth-card" style={{ maxWidth: 440, textAlign: 'center', alignItems: 'center' }}>
        <img src="/media/mascote.webp" alt="" style={{ width: 110, height: 110, objectFit: 'cover', objectPosition: 'top', borderRadius: 28 }} />
        <span className="badge-ic" style={{ width: 56, height: 56, borderRadius: 18, background: expired ? 'var(--warn-bg, #fff4e5)' : 'var(--lime)', color: expired ? 'var(--warn, #b45309)' : 'var(--lime-ink, #1f0b4d)' }}>
          <Icon name={expired ? 'alert' : 'checkCircle'} size={30} />
        </span>
        {expired ? (
          <>
            <h1 style={{ fontSize: '1.4rem' }}>Este link já não é válido</h1>
            <p className="muted">O link expirou ou já foi usado. Abra o app, toque em “Entrar” e, se for preciso, em “Reenviar e-mail de confirmação”.</p>
          </>
        ) : (
          <>
            <h1 style={{ fontSize: '1.4rem' }}>E-mail confirmado!</h1>
            <p className="muted">A sua conta está pronta. A entrar no app…</p>
          </>
        )}
        <button className="btn lime lg block" onClick={open}>{expired ? 'Abrir o B2 Rota' : 'Entrar agora'} <Icon name="right" size={18} /></button>
        {!expired && <p className="small muted">Se usa o app instalado no telemóvel, pode também fechar esta página e abri-lo.</p>}
      </div>
    </div>
  );
}
