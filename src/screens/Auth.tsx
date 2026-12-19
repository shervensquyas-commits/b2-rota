import { useEffect, useState } from 'react';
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

const NAME_KEY = 'b2-pending-name';
const lsGet = (k: string) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sem storage */ } };

export function Login({ onDone }: { onDone: (s: Session) => void }) {
  const [name, setName] = useState(lsGet(NAME_KEY));
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [show, setShow] = useState(false);
  const [mode, setMode] = useState<'entrar' | 'criar'>('entrar');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const nm = name.trim();

  const submit = async () => {
    setErr(''); setInfo('');
    if (mode === 'criar' && nm.length < 2) return setErr('Escreva o seu nome.');
    if (!email.includes('@')) return setErr('Escreva um e-mail válido.');
    if (pass.length < 6) return setErr('A senha precisa de pelo menos 6 caracteres.');
    setBusy(true);
    try {
      if (nm) lsSet(NAME_KEY, nm);
      if (mode === 'criar') await signUp(email.trim(), pass); else await signIn(email.trim(), pass);
      const s = await cloudSession();
      if (!s) throw new Error('Não foi possível entrar. Tente de novo.');
      onDone({ ...s, name: s.name || nm || email.split('@')[0] });
    } catch (e: any) {
      const m = String(e.message || e);
      if (m.startsWith('Conta criada')) { setInfo(m); setMode('entrar'); } else setErr(m);
    } finally { setBusy(false); }
  };

  const local = async () => {
    if (nm.length < 2) return setErr('Escreva o seu nome para começar.');
    lsSet(NAME_KEY, nm);
    const s: Session = { mode: 'local', userId: uid(), name: nm, teamId: 'local' };
    await setSession(s);
    onDone(s);
  };

  const nameField = (
    <div className="input-wrap"><Icon name="user" size={18} /><input id="nome" className="input" autoComplete="given-name" placeholder="O seu nome" value={name} onChange={e => setName(e.target.value)} aria-label="O seu nome" /></div>
  );

  return (
    <div className="auth">
      <div className="col" style={{ width: '100%', maxWidth: 440, gap: 18, alignItems: 'center' }}>
        <div className="row" style={{ gap: 14 }}>
          <img src="/icons/icon-192.png" alt="" style={{ width: 64, height: 64, borderRadius: 18, boxShadow: '0 16px 36px -12px rgba(0,0,0,.6)' }} />
          <div className="wordmark" style={{ fontSize: '2.2rem' }}><b>B2</b><br /><i>Rota</i></div>
        </div>
        <p style={{ color: '#d9ccff', fontWeight: 600, marginTop: -6 }}>Menos quilómetros. Mais resultados.</p>
        <form className="auth-card" onSubmit={e => { e.preventDefault(); void submit(); }}>
          <h1 style={{ textAlign: 'center', fontSize: '1.3rem' }}>{mode === 'entrar' ? 'Acesse a sua conta' : 'Criar conta nova'}</h1>
          {mode === 'criar' && <p className="small muted" style={{ textAlign: 'center', marginTop: -6 }}>Grátis. Depois escolhe se vai usar sozinho(a) ou em equipe.</p>}
          {cloudReady ? (
            <>
              {mode === 'criar' && nameField}
              <div className="input-wrap"><Icon name="mail" size={18} /><input id="email" className="input" type="email" autoComplete="email" placeholder="seuemail@exemplo.com" value={email} onChange={e => setEmail(e.target.value)} aria-label="E-mail" /></div>
              <div className="input-wrap">
                <Icon name="lock" size={18} />
                <input id="senha" className="input" type={show ? 'text' : 'password'} autoComplete={mode === 'criar' ? 'new-password' : 'current-password'} placeholder="Senha (mínimo 6)" value={pass} onChange={e => setPass(e.target.value)} aria-label="Senha" style={{ paddingRight: 48 }} />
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
                {mode === 'entrar' ? <>Primeira vez aqui? <button type="button" className="btn ghost sm" onClick={() => { setMode('criar'); setErr(''); }}>Criar conta</button></>
                  : <>Já tem conta? <button type="button" className="btn ghost sm" onClick={() => { setMode('entrar'); setErr(''); }}>Entrar</button></>}
              </p>
              <details className="small" style={{ color: 'var(--muted)', textAlign: 'center' }}>
                <summary style={{ cursor: 'pointer' }}>Usar só neste aparelho, sem conta</summary>
                <div className="col" style={{ gap: 8, marginTop: 8 }}>
                  {nameField}
                  <button type="button" className="btn line block" onClick={local}>Começar sem conta</button>
                  <span className="tiny">Os dados ficam só neste telemóvel e não passam para outra pessoa.</span>
                </div>
              </details>
            </>
          ) : (
            <>
              <p className="muted small">A nuvem ainda não está ligada. Pode usar já; os dados ficam guardados neste aparelho.</p>
              {nameField}
              {err && <p className="err">{err}</p>}
              <button type="button" className="btn lime lg block" onClick={local}>Começar <Icon name="right" /></button>
            </>
          )}
        </form>
      </div>
    </div>
  );
}

type Kind = 'solo' | 'nova' | 'codigo';

export function TeamSetup({ session, onDone }: { session: Session; onDone: (s: Session) => void }) {
  const [kind, setKind] = useState<Kind | null>(null);
  const [me, setMe] = useState(session.name || lsGet(NAME_KEY));
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [created, setCreated] = useState<Session | null>(null);
  const who = me.trim();

  const go = async () => {
    if (who.length < 2) return setErr('Escreva o seu nome.');
    setBusy(true); setErr('');
    try {
      const t = kind === 'codigo' ? await joinTeam(code.trim().toUpperCase(), who)
        : await createTeam(kind === 'solo' ? `Rota de ${who}` : (name.trim() || `Equipe de ${who}`), who);
      const s: Session = { ...session, name: who, teamId: t.id, teamName: t.name, inviteCode: t.invite_code };
      await setSession(s);
      if (kind === 'nova') setCreated(s); else onDone(s);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  if (created) return (
    <div className="auth">
      <div className="auth-card">
        <h1 style={{ fontSize: '1.3rem' }}>Equipe criada ✅</h1>
        <p className="muted">Passe este código a quem vai trabalhar consigo. A pessoa cria a conta dela e escolhe “Entrar numa equipe”.</p>
        <div style={{ textAlign: 'center', fontSize: '2rem', fontWeight: 900, letterSpacing: '.3em', padding: '14px 0', userSelect: 'all' }}>{created.inviteCode}</div>
        <button className="btn line block" onClick={async () => {
          const txt = `Entre na minha equipe no B2 Rota (${location.origin}) com o código ${created.inviteCode}`;
          try { if (navigator.share) await navigator.share({ text: txt }); else await navigator.clipboard.writeText(txt); } catch { /* cancelado */ }
        }}><Icon name="share" size={18} /> Enviar convite</button>
        <span className="hint">Fica sempre em Perfil → Equipe.</span>
        <button className="btn lime lg block" onClick={() => onDone(created)}>Começar <Icon name="right" /></button>
      </div>
    </div>
  );

  const opts: { k: Kind; icon: string; t: string; d: string }[] = [
    { k: 'solo', icon: 'user', t: 'Só eu', d: 'Trabalho sozinho(a). Pode convidar alguém depois.' },
    { k: 'nova', icon: 'users', t: 'Criar uma equipe', d: 'Duas ou mais pessoas a partilhar entregas, rotas e contas.' },
    { k: 'codigo', icon: 'key', t: 'Entrar numa equipe', d: 'Alguém já criou e passou-me um código.' },
  ];

  return (
    <div className="auth">
      <div className="auth-card">
        <h1 style={{ fontSize: '1.3rem' }}>Bem-vindo(a) ao B2 Rota 👋</h1>
        <div className="field"><label htmlFor="me">O seu nome</label><input id="me" className="input" value={me} onChange={e => setMe(e.target.value)} placeholder="Como quer ser chamado(a)" /></div>
        <p className="small muted" style={{ marginBottom: -4 }}>Como vai usar o app?</p>
        <div className="col" style={{ gap: 8 }} role="radiogroup" aria-label="Como vai usar o app">
          {opts.map(o => (
            <button key={o.k} type="button" role="radio" aria-checked={kind === o.k} className={'opt-card' + (kind === o.k ? ' on' : '')} onClick={() => { setKind(o.k); setErr(''); }}>
              <span className="badge-ic"><Icon name={o.icon as any} /></span>
              <span className="grow" style={{ textAlign: 'left' }}><b>{o.t}</b><br /><span className="small muted">{o.d}</span></span>
            </button>
          ))}
        </div>
        {kind === 'nova' && <div className="field"><label htmlFor="tn">Nome da equipe</label><input id="tn" className="input" value={name} onChange={e => setName(e.target.value)} placeholder={`Equipe de ${who || '…'}`} /></div>}
        {kind === 'codigo' && <div className="field"><label htmlFor="tc">Código de convite</label><input id="tc" className="input" style={{ textTransform: 'uppercase', letterSpacing: '.2em', fontWeight: 800, fontSize: '1.2rem' }} maxLength={6} value={code} onChange={e => setCode(e.target.value)} placeholder="ABC123" /><span className="hint">Quem criou a equipe vê o código em Perfil → Equipe.</span></div>}
        {err && <p className="err">{err}</p>}
        <button className="btn lime lg block" disabled={busy || !kind || (kind === 'codigo' && code.trim().length < 6)} onClick={go}>{busy ? 'Aguarde…' : 'Continuar'} <Icon name="right" /></button>
        <button className="btn ghost sm" onClick={() => signOut()}>Sair</button>
      </div>
    </div>
  );
}

// Boas-vindas: as duas têm vídeo próprio; qualquer outra pessoa vê uma apresentação em slides
// com o nome dela (falado pela voz do telemóvel, se estiver disponível).
export function Welcome({ name, onClose }: { name: string; onClose: () => void }) {
  const n = name.trim().toLowerCase();
  if (/^bea/.test(n)) return <WelcomeVideo src="/media/welcome-beatriz.mp4" name={name} onClose={onClose} />;
  if (/^b[aá]r/.test(n)) return <WelcomeVideo src="/media/welcome-barbara.mp4" name={name} onClose={onClose} />;
  return <WelcomeGeneric name={name} onClose={onClose} />;
}

// Outras pessoas: primeiro o vídeo geral do B2-Bot (com o nome delas no título), depois os slides.
function WelcomeGeneric({ name, onClose }: { name: string; onClose: () => void }) {
  const [step, setStep] = useState<'video' | 'tour'>('video');
  if (step === 'video') return <WelcomeVideo src="/media/welcome-geral.mp4" name={name} onClose={() => setStep('tour')} onSkip={onClose} />;
  return <WelcomeTour name={name} onClose={onClose} />;
}

function WelcomeVideo({ src, name, onClose, onSkip }: { src: string; name: string; onClose: () => void; onSkip?: () => void }) {
  const [blocked, setBlocked] = useState(false);
  const first = (name.trim().split(/\s+/)[0] || '').replace(/^./, c => c.toUpperCase());
  return (
    <div className="welcome" role="dialog" aria-label="Boas-vindas">
      <h1 style={{ color: '#fff', textAlign: 'center' }}>O B2-Bot tem um recado para si, {first} 💜</h1>
      <video src={src} autoPlay playsInline controls={blocked} onEnded={() => setTimeout(onClose, 1200)} onError={onClose}
        ref={v => { if (v) v.play().catch(() => setBlocked(true)); }} />
      <div className="row">
        {blocked && <button className="btn lime" onClick={e => { const v = (e.currentTarget.parentElement?.previousElementSibling as HTMLVideoElement); v?.play(); setBlocked(false); }}><Icon name="play" size={18} /> Ver vídeo</button>}
        <button className="btn line" style={{ background: 'transparent', color: '#fff', borderColor: 'rgba(255,255,255,.3)' }} onClick={onSkip || onClose}>{blocked ? 'Pular' : 'Pular apresentação'}</button>
      </div>
    </div>
  );
}

const TOUR = (first: string) => [
  { icon: 'route', t: `Olá, ${first}! Eu sou o B2-Bot.`, d: 'Vou ajudar a fazer as suas entregas com menos quilómetros, menos tempo e mais dinheiro no bolso.', say: `Olá, ${first}! Eu sou o B2-Bot. Vou ajudar a fazer as suas entregas com menos quilómetros e mais dinheiro no bolso.` },
  { icon: 'camera', t: 'Tire foto da lista do dia', d: 'Foto, galeria ou PDF da lista da transportadora. Eu leio as moradas todas e ponho cada uma no mapa.', say: 'Tire uma foto da lista do dia, ou mande o PDF. Eu leio as moradas todas e ponho no mapa.' },
  { icon: 'pin', t: 'Um toque e a rota fica pronta', d: 'Eu ordeno as paradas para gastar menos, junto pacotes da mesma morada e mostro a hora prevista de cada entrega.', say: 'Com um toque, eu monto a melhor ordem das paradas e mostro a hora prevista de cada entrega.' },
  { icon: 'nav', t: 'Navegue e confirme', d: 'Siga pelo app, Waze ou Google Maps. Marque entregue, falhou ou devolução. Pode partilhar a rota por WhatsApp.', say: 'Depois é só navegar, pelo app, pelo Waze ou pelo Google Maps, e marcar cada entrega.' },
  { icon: 'wallet', t: 'Veja quanto ganhou de verdade', d: 'Combustível, custos do carro, ganhos e metas. Tudo calculado sozinho.', say: 'No fim do dia, vê quanto ganhou de verdade, já tirando o combustível e os custos do carro.' },
  { icon: 'sparkle', t: 'Quanto mais usar, mais certo fico', d: 'Eu aprendo o seu tempo em cada porta e no trânsito. Se uma rota sair estranha, toque em “Reportar problema”.', say: 'Quanto mais usar, mais eu aprendo o seu ritmo. Boas entregas!' },
];

function WelcomeTour({ name, onClose }: { name: string; onClose: () => void }) {
  const first = (name.trim().split(/\s+/)[0] || 'tudo bem').replace(/^./, c => c.toUpperCase());
  const slides = TOUR(first);
  const [i, setI] = useState(0);
  const [voice, setVoice] = useState(true);
  const sl = slides[i];
  useEffect(() => {
    if (!voice || !('speechSynthesis' in window)) return;
    try {
      const u = new SpeechSynthesisUtterance(sl.say); u.lang = 'pt-BR'; u.rate = 1.02;
      const v = speechSynthesis.getVoices().find(x => /pt(-|_)BR/i.test(x.lang)) || speechSynthesis.getVoices().find(x => /^pt/i.test(x.lang)); if (v) u.voice = v;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch { /* sem voz */ }
    return () => { try { speechSynthesis.cancel(); } catch { /* */ } };
  }, [i, voice]);
  const last = i === slides.length - 1;
  const close = () => { try { speechSynthesis.cancel(); } catch { /* */ } onClose(); };
  return (
    <div className="welcome tour" role="dialog" aria-label="Apresentação do B2 Rota">
      <button className="iconbtn ghost tour-x" aria-label={voice ? 'Desligar voz' : 'Ligar voz'} onClick={() => setVoice(!voice)}><Icon name={voice ? 'volume' : 'mute'} size={20} /></button>
      <div className="tour-card" key={i}>
        <div className="tour-art">
          <img src="/media/mascote.webp" alt="" className="tour-bot" />
          <span className="tour-badge"><Icon name={sl.icon as any} size={26} /></span>
        </div>
        <h1>{sl.t}</h1>
        <p>{sl.d}</p>
      </div>
      <div className="tour-dots" aria-label={`Passo ${i + 1} de ${slides.length}`}>{slides.map((_, k) => <button key={k} className={k === i ? 'on' : ''} aria-label={`Ir para o passo ${k + 1}`} onClick={() => setI(k)} />)}</div>
      <div className="row" style={{ gap: 10, width: '100%', maxWidth: 420 }}>
        {i > 0 ? <button className="btn line grow tour-ghost" onClick={() => setI(i - 1)}>Voltar</button> : <button className="btn line grow tour-ghost" onClick={close}>Pular</button>}
        <button className="btn lime grow" onClick={() => (last ? close() : setI(i + 1))}>{last ? 'Começar' : 'Seguinte'} <Icon name="right" size={18} /></button>
      </div>
      {last && <p className="small" style={{ color: '#bfaef0', textAlign: 'center' }}>Quer ver tudo em vídeo? Está em Perfil → Tutorial.</p>}
    </div>
  );
}

export { PEOPLE };
