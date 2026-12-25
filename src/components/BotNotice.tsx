import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Bot } from './Bot';
import { Icon } from './Icon';
import { driving, dropKey, dropNotice, notices, setHost, subNotices, botSay } from '../lib/botSay';
import { clock, inMaint, KINDS, loadMessages, maintNow, maintSoon, markRead, useMessages, windowText } from '../lib/messages';
import { ensurePush } from '../lib/push';
import { askNotif, notifPermission } from '../lib/notify';
import { applyUpdate, busy, useApplying, useUpdateReady, useUpdateStuck } from '../lib/version';
import { toast, useOnline } from '../lib/store';
import { syncNow, type SyncState } from '../lib/sync';
import { somRecado } from '../lib/som';

/** O mascote sobe no canto com o recado. Um de cada vez; espera se houver uma janela aberta. */
export function BotNotice({ sync }: { sync?: SyncState }) {
  const list = useSyncExternalStore(subNotices, notices, notices); const cur = list.find(n => n.key === 'upd') ?? list[0];
  const [show, setShow] = useState(false); const [out, setOut] = useState(false);
  useEffect(() => { setHost(true); return () => setHost(false); }, []);
  useEffect(() => {
    if (!cur) { setShow(false); return; }
    setOut(false); let t = 0, live = true;
    const open = () => {
      if (!live) return;
      if (driving() && cur.sticky) { t = window.setTimeout(open, 3000); return; } // recado importante: espera a navegação acabar
      if (driving()) { toast(cur.title ? `${cur.title} — ${cur.text}` : cur.text, 'info', cur.action); dropNotice(cur.id); return; }
      if (document.querySelector('.sheet-back, .mfx, .noel')) { t = window.setTimeout(open, 900); return; }
      setShow(true); navigator.vibrate?.(25); somRecado();
      if (!cur.sticky) t = window.setTimeout(() => close(), (cur.action ? 11000 : 5200) + cur.text.length * 35);
    };
    const close = () => { if (!live) return; setOut(true); t = window.setTimeout(() => dropNotice(cur.id), 260); };
    t = window.setTimeout(open, 250);
    return () => { live = false; clearTimeout(t); setShow(false); };
  }, [cur?.id]);
  useEffect(() => { const r = document.documentElement; if (show) r.dataset.recado = '1'; else delete r.dataset.recado; return () => { delete r.dataset.recado; }; }, [show]);

  // internet caiu / voltou
  const online = useOnline(); const [was, setWas] = useState(online);
  useEffect(() => {
    if (online === was) return; setWas(online);
    if (online) { dropKey('off'); botSay({ key: 'on', act: 'pulo', text: 'A internet voltou! Já estou enviando o que ficou salvo.' }); void syncNow(); }
    else { dropKey('on'); botSay({ key: 'off', act: 'triste', text: 'Ficamos sem internet. Pode continuar: eu guardo tudo aqui e envio depois.' }); }
  }, [online]);
  // o servidor não responde (manutenção ou falha): avisa no máximo de 15 em 15 minutos
  const since = useRef(0), told = useRef(0);
  useEffect(() => {
    const st = sync?.status;
    if (st === 'idle' || st === 'off' || st === 'offline') { if (st === 'idle' && since.current && told.current > since.current) botSay({ key: 'ok', act: 'pulo', text: sync?.conflicts ? 'O servidor voltou. Há alterações em conflito para rever: toque no estado, no Início.' : sync?.pending ? 'O servidor voltou. Continuo a enviar o que falta.' : 'O servidor voltou. Está tudo sincronizado!' }); since.current = 0; if (st === 'idle') dropKey('srv'); return; }
    if (st !== 'error') return;
    if (!since.current) since.current = Date.now();
    const t = setTimeout(() => { if (Date.now() - told.current < 9e5) return; told.current = Date.now(); botSay({ key: 'srv', act: 'pensa', title: inMaint() ? 'Estamos em manutenção' : 'O servidor não respondeu', text: inMaint() ? `Volta às ${clock(inMaint()!.ends!)}. Pode continuar: suas entregas ficam salvas no celular.` : 'Pode ser manutenção. Suas entregas estão salvas no celular e eu tento de novo sozinho.' }); }, Math.max(0, 12000 - (Date.now() - since.current)));
    return () => clearTimeout(t);
  }, [sync?.status]);
  // versão nova à espera (a pessoa está no meio de alguma coisa)
  const ready = useUpdateReady(), stuck = useUpdateStuck(), applyingUpdate = useApplying();
  const [blocked, setBlocked] = useState(busy);
  useEffect(() => {
    if (!ready && !stuck && !applyingUpdate) { dropKey('upd'); return; }
    if (!ready || !online || applyingUpdate) return;
    botSay({ key: 'upd', sticky: true, act: 'entrega', title: 'Chegou versão nova!', text: 'Suas entregas ficam salvas. Você pode atualizar agora ou aguardar a atualização automática quando estiver livre.' });
  }, [ready, stuck, applyingUpdate, online]);
  useEffect(() => {
    if (cur?.key !== 'upd') return;
    const check = () => setBlocked(busy()); check();
    const t = window.setInterval(check, 250);
    window.addEventListener('hashchange', check); document.addEventListener('focusin', check); document.addEventListener('focusout', check);
    return () => { clearInterval(t); window.removeEventListener('hashchange', check); document.removeEventListener('focusin', check); document.removeEventListener('focusout', check); };
  }, [cur?.key]);
  const isUpdate = cur?.key === 'upd';
  const updateText = applyingUpdate ? 'Atualizando o app…' : blocked || driving() ? 'Atualizar depois da rota ou do formulário. Suas entregas ficam salvas.' : !online ? 'Sem internet. Suas entregas ficam salvas; atualizo quando voltar.' : stuck ? 'O pacote ainda não chegou. Você pode tentar de novo ou continuar.' : ready ? 'Atualize agora ou aguarde a atualização automática. Suas entregas ficam salvas.' : 'Conferindo a versão…';

  if (!cur || !show || (isUpdate && driving())) return null;
  return (
    <div className={'bot-pop' + (out ? ' out' : '')} role="status">
      <div className="bot-pop-say">
        {cur.title && <b>{cur.title}</b>}<span>{isUpdate ? updateText : cur.text}</span>
        {isUpdate && online && !blocked && !driving() && !applyingUpdate && ready && <button className="btn lime sm" onClick={() => void applyUpdate()}>Atualizar agora</button>}

        {cur.action && <button className="btn lime sm" onClick={() => { cur.action!.run(); dropNotice(cur.id); }}>{cur.action.label}</button>}
        <button className="x" aria-label="Fechar recado" onClick={() => { cur.onClose?.(); dropNotice(cur.id); }}><Icon name="x" size={16} /></button>
      </div>
      <div className="bot-pop-bot"><Bot act={cur.act} /></div>
    </div>
  );
}
/** Tela rápida enquanto o app troca de versão. */
export function UpdatingScreen() {
  const on = useApplying(); if (!on) return null;
  return <div className="bot-upd" role="status"><div><Bot act="danca" /></div><b>Atualizando o app…</b><span>É rapidinho, não feche.</span><i /></div>;
}

/** Recados do administrador: o mascote entrega cada um e só some quando a pessoa confirma. */
export function Messages() {
  const list = useMessages();
  useEffect(() => {
    const go = () => { if (!document.hidden) void loadMessages(); }; const t = setTimeout(() => { go(); void ensurePush(); }, 2500), i = setInterval(go, 3 * 60e3);
    const sw = (e: MessageEvent) => { if (e.data?.b2 === 'recado') void loadMessages(); };
    document.addEventListener('visibilitychange', go); addEventListener('online', go); navigator.serviceWorker?.addEventListener('message', sw);
    return () => { clearTimeout(t); clearInterval(i); document.removeEventListener('visibilitychange', go); removeEventListener('online', go); navigator.serviceWorker?.removeEventListener('message', sw); };
  }, []);
  // ainda não decidiu sobre as notificações: o mascote pergunta (no máximo de 3 em 3 dias)
  useEffect(() => {
    const t = setTimeout(() => {
      let last = 0; try { last = +(localStorage.getItem('b2-ask-notif') || 0); } catch { /* */ }
      if (notifPermission() !== 'default' || Date.now() - last < 3 * 864e5) return; try { localStorage.setItem('b2-ask-notif', String(Date.now())); } catch { /* */ }
      botSay({ key: 'perm', act: 'carta', title: 'Posso te chamar?', text: 'Com as notificações ligadas, meus recados chegam até com o app fechado.', action: { label: 'Pode sim', run: () => void askNotif() } });
    }, 15000);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    for (const m of list) if (!m.read) {
      const ok = () => { void markRead(m.id); };
      botSay({ key: 'msg' + m.id, sticky: true, act: KINDS[m.kind]?.act || 'carta', title: m.title, text: [windowText(m), m.body].filter(Boolean).join(' ') || 'Recado do B2 Rota.', action: { label: 'Entendi', run: ok }, onClose: ok });
    } else dropKey('msg' + m.id);
  }, [list]);
  return null;
}
/** Faixa no topo na hora que antecede e durante a manutenção. */
export function MaintBar() {
  const list = useMessages(); const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick(x => x + 1), 20000); return () => clearInterval(i); }, []);
  const now = maintNow(list), soon = maintSoon(list); if (!now && !soon) return null;
  return <div className={'update-bar maint' + (now ? ' on' : '')} role="status"><Icon name="wrench" size={16} /><span>{now ? `Em manutenção até ${clock(now.ends!)}. Pode continuar, fica tudo salvo.` : `Manutenção às ${clock(soon!.starts!)}, até ${clock(soon!.ends!)}`}</span></div>;
}

