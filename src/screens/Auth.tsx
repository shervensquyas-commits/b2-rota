import { useState } from 'react';
import { Icon } from '../components/Icon';
import { cloudReady, cloudSession, createTeam, joinTeam, resetPassword, signIn, signOut, signUp } from '../lib/sync';
import { setSession, uid, type Session } from '../lib/db';

const PEOPLE = [
  { name: 'Bárbara', img: '/media/avatar-barbara.webp' },
  { name: 'Beatriz', img: '/media/avatar-beatriz.webp' },
];

export function Logo({ size = 1 }: { size?: number }) {
  return (
    <div className="row" style={{ gap: 12 * size, justifyContent: 'center' }}>
      <img src="/icons/icon-192.png" alt="" style={{ width: 62 * size, height: 62 * size, borderRadius: 18 * size, boxShadow: '0 12px 30px -10px rgba(0,0,0,.5)' }} />
      <div className="wordmark" style={{ fontSize: `${2.1 * size}rem`, color: 'var(--brand-700)' }}>
        <span style={{ color: 'inherit' }}>B2</span><br /><i>Rota</i>
      </div>
    </div>
  );
}

export function Splash({ text = 'A carregar o seu centro de entregas…' }: { text?: string }) {
  return (
    <div className="splash">
      <img className="logo" src="/icons/icon-512.png" alt="B2 Rota" />
      <div className="wordmark" style={{ fontSize: '2.4rem', textAlign: 'center' }}><b>B2 </b><i>Rota</i></div>
      <p style={{ color: '#d9ccff', fontWeight: 600, letterSpacing: '.04em' }}>Planeje · Entregue · Ganhe</p>
      <div style={{ width: 180 }} className="bar"><i style={{ width: '70%', animation: 'sk 1.2s infinite' }} /></div>
      <p className="small" style={{ color: '#bfaef0' }}>{text}</p>
    </div>
  );
}

export function Login({ onDone }: { onDone: (s: Session) => void }) {
  const [who, setWho] = useState(PEOPLE[0].name);
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [show, setShow] = useState(false);
  const [mode, setMode] = useState<'entrar' | 'criar'>('entrar');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');

  const submit = async () => {
    setErr(''); setInfo('');
    if (!email.includes('@')) return setErr('Escreva um e-mail válido.');
    if (pass.length < 6) return setErr('A senha precisa de pelo menos 6 caracteres.');
    setBusy(true);
    try {
      if (mode === 'criar') await signUp(email.trim(), pass); else await signIn(email.trim(), pass);
      const s = await cloudSession();
      if (!s) throw new Error('Não foi possível entrar. Tente de novo.');
      onDone({ ...s, name: s.name || who });
    } catch (e: any) {
      const m = String(e.message || e);
      if (m.startsWith('Conta criada')) { setInfo(m); setMode('entrar'); } else setErr(m);
    } finally { setBusy(false); }
  };

  const local = async () => {
    const s: Session = { mode: 'local', userId: uid(), name: who, teamId: 'local' };
    await setSession(s);
    onDone(s);
  };

  return (
    <div className="auth">
      <div className="col" style={{ width: '100%', maxWidth: 440, gap: 18, alignItems: 'center' }}>
        <div className="row" style={{ gap: 14 }}>
          <img src="/icons/icon-192.png" alt="" style={{ width: 64, height: 64, borderRadius: 18, boxShadow: '0 16px 36px -12px rgba(0,0,0,.6)' }} />
          <div className="wordmark" style={{ fontSize: '2.2rem' }}><b>B2</b><br /><i>Rota</i></div>
        </div>
        <p style={{ color: '#d9ccff', fontWeight: 600, marginTop: -6 }}>Menos quilómetros. Mais resultados.</p>
        <form className="auth-card" onSubmit={e => { e.preventDefault(); void submit(); }}>
          <h1 style={{ textAlign: 'center', fontSize: '1.3rem' }}>{mode === 'entrar' ? 'Acesse a sua conta' : 'Criar conta'}</h1>
          <div className="who" role="radiogroup" aria-label="Quem está a entrar">
            {PEOPLE.map(p => (
              <button type="button" key={p.name} role="radio" aria-checked={who === p.name} className={who === p.name ? 'on' : ''} onClick={() => setWho(p.name)}>
                <img src={p.img} alt="" /> {p.name}
              </button>
            ))}
          </div>
          {cloudReady ? (
            <>
              <div className="input-wrap"><Icon name="mail" size={18} /><input id="email" className="input" type="email" autoComplete="email" placeholder="seuemail@exemplo.com" value={email} onChange={e => setEmail(e.target.value)} aria-label="E-mail" /></div>
              <div className="input-wrap">
                <Icon name="lock" size={18} />
                <input id="senha" className="input" type={show ? 'text' : 'password'} autoComplete={mode === 'criar' ? 'new-password' : 'current-password'} placeholder="Senha" value={pass} onChange={e => setPass(e.target.value)} aria-label="Senha" style={{ paddingRight: 48 }} />
                <button type="button" className="iconbtn ghost trail" aria-label={show ? 'Esconder senha' : 'Mostrar senha'} onClick={() => setShow(!show)}><Icon name={show ? 'eyeOff' : 'eye'} size={18} /></button>
              </div>
              {err && <p className="err">{err}</p>}
              {info && <p className="callout info small" style={{ padding: 10 }}>{info}</p>}
              <button className="btn lime lg block" disabled={busy}>{busy ? 'Aguarde…' : mode === 'entrar' ? 'Entrar' : 'Criar conta'} <Icon name="right" /></button>
              {mode === 'entrar' && (
                <button type="button" className="btn ghost sm" onClick={async () => {
                  if (!email.includes('@')) return setErr('Escreva o seu e-mail acima e toque de novo.');
                  try { await resetPassword(email.trim()); setInfo('Enviámos um link para criar uma nova senha.'); } catch (e: any) { setErr(e.message); }
                }}>Esqueceu a senha?</button>
              )}
              <div className="divider" />
              <p className="small" style={{ textAlign: 'center' }}>
                {mode === 'entrar' ? <>Primeiro acesso? <button type="button" className="btn ghost sm" onClick={() => setMode('criar')}>Criar conta</button></>
                  : <>Já tem conta? <button type="button" className="btn ghost sm" onClick={() => setMode('entrar')}>Entrar</button></>}
              </p>
              <button type="button" className="btn ghost sm" style={{ color: 'var(--muted)' }} onClick={local}>Usar só neste aparelho, sem conta</button>
            </>
          ) : (
            <>
              <p className="muted small">A nuvem ainda não está ligada. Pode usar já; os dados ficam guardados neste aparelho.</p>
              <button type="button" className="btn lime lg block" onClick={local}>Começar como {who} <Icon name="right" /></button>
            </>
          )}
        </form>
        <p className="small" style={{ color: '#bfaef0' }}>Três Lagoas · MS</p>
      </div>
    </div>
  );
}

export function TeamSetup({ session, onDone }: { session: Session; onDone: (s: Session) => void }) {
  const [tab, setTab] = useState<'nova' | 'codigo'>('nova');
  const [name, setName] = useState('B2 · Bárbara & Beatriz');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => {
    setBusy(true); setErr('');
    try {
      const t = tab === 'nova' ? await createTeam(name, session.name) : await joinTeam(code, session.name);
      const s: Session = { ...session, teamId: t.id, teamName: t.name, inviteCode: t.invite_code };
      await setSession(s); onDone(s);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="auth">
      <div className="auth-card">
        <h1 style={{ fontSize: '1.3rem' }}>Olá, {session.name}! 👋</h1>
        <p className="muted">As duas partilham a mesma equipe: entregas, rotas e contas ficam iguais nos dois telemóveis.</p>
        <div className="seg">
          <button className={tab === 'nova' ? 'on' : ''} onClick={() => setTab('nova')}>Sou a primeira</button>
          <button className={tab === 'codigo' ? 'on' : ''} onClick={() => setTab('codigo')}>Tenho um código</button>
        </div>
        {tab === 'nova' ? (
          <div className="field"><label htmlFor="tn">Nome da equipe</label><input id="tn" className="input" value={name} onChange={e => setName(e.target.value)} /><span className="hint">Depois aparece um código de convite para a sua irmã entrar.</span></div>
        ) : (
          <div className="field"><label htmlFor="tc">Código de convite</label><input id="tc" className="input" style={{ textTransform: 'uppercase', letterSpacing: '.2em', fontWeight: 800, fontSize: '1.2rem' }} maxLength={6} value={code} onChange={e => setCode(e.target.value)} placeholder="ABC123" /><span className="hint">Está em Perfil → Equipe no telemóvel da outra.</span></div>
        )}
        {err && <p className="err">{err}</p>}
        <button className="btn lime lg block" disabled={busy || (tab === 'codigo' && code.trim().length < 6)} onClick={go}>{busy ? 'Aguarde…' : 'Continuar'} <Icon name="right" /></button>
        <button className="btn ghost sm" onClick={() => signOut()}>Sair</button>
      </div>
    </div>
  );
}

export function Welcome({ name, onClose }: { name: string; onClose: () => void }) {
  const src = name.toLowerCase().startsWith('bea') ? '/media/welcome-beatriz.mp4' : '/media/welcome-barbara.mp4';
  const [blocked, setBlocked] = useState(false);
  return (
    <div className="welcome" role="dialog" aria-label="Boas-vindas">
      <h1 style={{ color: '#fff', textAlign: 'center' }}>O B2-Bot tem um recado para si, {name} 💜</h1>
      <video src={src} autoPlay playsInline controls={blocked} onEnded={() => setTimeout(onClose, 1200)}
        ref={v => { if (v) v.play().catch(() => setBlocked(true)); }} />
      <div className="row">
        {blocked && <button className="btn lime" onClick={e => { const v = (e.currentTarget.parentElement?.previousElementSibling as HTMLVideoElement); v?.play(); setBlocked(false); }}><Icon name="play" size={18} /> Ver vídeo</button>}
        <button className="btn line" style={{ background: 'transparent', color: '#fff', borderColor: 'rgba(255,255,255,.3)' }} onClick={onClose}>{blocked ? 'Pular' : 'Pular apresentação'}</button>
      </div>
    </div>
  );
}

export { PEOPLE };
