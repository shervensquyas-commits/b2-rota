import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Bot } from './Bot';
import { Icon } from './Icon';
import { driving, dropKey, dropNotice, notices, setHost, subNotices, botSay } from '../lib/botSay';
import { applyUpdate, useApplying, useUpdateReady } from '../lib/version';
import { toast, useOnline } from '../lib/store';
import { syncNow, type SyncState } from '../lib/sync';

/** O mascote sobe no canto com o recado. Um de cada vez; espera se houver uma janela aberta. */
export function BotNotice({ sync }: { sync?: SyncState }) {
  const list = useSyncExternalStore(subNotices, notices, notices); const cur = list[0];
  const [show, setShow] = useState(false); const [out, setOut] = useState(false);
  useEffect(() => { setHost(true); return () => setHost(false); }, []);
  useEffect(() => {
    if (!cur) { setShow(false); return; }
    setOut(false); let t = 0, live = true;
    const open = () => {
      if (!live) return;
      if (driving()) { toast(cur.title ? `${cur.title} — ${cur.text}` : cur.text, 'info', cur.action); dropNotice(cur.id); return; }
      if (document.querySelector('.sheet-back, .mfx')) { t = window.setTimeout(open, 900); return; }
      setShow(true); navigator.vibrate?.(25);
      t = window.setTimeout(() => close(), (cur.action ? 11000 : 5200) + cur.text.length * 35);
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
    if (online) { dropKey('off'); botSay({ key: 'on', act: 'pulo', text: 'A internet voltou! Já estou enviando o que ficou guardado.' }); void syncNow(); }
    else { dropKey('on'); botSay({ key: 'off', act: 'triste', text: 'Ficamos sem internet. Pode continuar: eu guardo tudo aqui e envio depois.' }); }
  }, [online]);
  // o servidor não responde (manutenção ou falha): avisa no máximo de 15 em 15 minutos
  const since = useRef(0), told = useRef(0);
  useEffect(() => {
    const st = sync?.status;
    if (st === 'idle' || st === 'off' || st === 'offline') { if (st === 'idle' && since.current && told.current > since.current) botSay({ key: 'ok', act: 'pulo', text: 'O servidor voltou. Está tudo sincronizado!' }); since.current = 0; if (st === 'idle') dropKey('srv'); return; }
    if (st !== 'error') return;
    if (!since.current) since.current = Date.now();
    const t = setTimeout(() => { if (Date.now() - told.current < 9e5) return; told.current = Date.now(); botSay({ key: 'srv', act: 'pensa', title: 'O servidor não respondeu', text: 'Pode ser manutenção. Suas entregas estão guardadas no celular e eu tento de novo sozinho.' }); }, Math.max(0, 12000 - (Date.now() - since.current)));
    return () => clearTimeout(t);
  }, [sync?.status]);
  // versão nova à espera (a pessoa está no meio de alguma coisa)
  const ready = useUpdateReady();
  useEffect(() => { if (!ready) return; const t = setTimeout(() => botSay({ key: 'upd', act: 'entrega', title: 'Chegou versão nova!', text: 'Atualizo quando você terminar aqui, ou agora se preferir.', action: { label: 'Atualizar agora', run: () => void applyUpdate() } }), 3000); return () => clearTimeout(t); }, [ready]);

  if (!cur || !show) return null;
  return (
    <div className={'bot-pop' + (out ? ' out' : '')} role="status">
      <div className="bot-pop-say">
        {cur.title && <b>{cur.title}</b>}<span>{cur.text}</span>
        {cur.action && <button className="btn lime sm" onClick={() => { cur.action!.run(); dropNotice(cur.id); }}>{cur.action.label}</button>}
        <button className="x" aria-label="Fechar recado" onClick={() => dropNotice(cur.id)}><Icon name="x" size={16} /></button>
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
