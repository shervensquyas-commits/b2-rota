import { useEffect, useMemo, useRef, useState } from 'react';
import { payFor, periodToday, unitsOf } from '../lib/calc';
import { entende, reordena, TELAS, validaIA, type Cmd, type Leitura } from '../lib/comando';
import { patch, patchMany, type Delivery } from '../lib/db';
import { brl, telLink, waLink } from '../lib/format';
import { navLinks } from '../lib/geo';
import { liveWhy } from '../lib/live';
import { marcaEntregue, marcaNaoDeu } from '../lib/marcar';
import { setManual } from '../lib/optimize';
import { ouve, podeOuvir, type Escuta, type Ouvido } from '../lib/ouvir';
import { temZap, textoAviso } from '../lib/recado';
import { go, toast, type Data } from '../lib/store';
import { today } from '../lib/format';
import { acorda, cala, diz, escolheVoz, prepara, vozAtual, vozes } from '../lib/voz';
import { Bot } from './Bot';
import { addrLine } from './DeliveryParts';
import { Etapas } from './Etapas';
import { Icon } from './Icon';
import { celebrate } from './MascotFX';
import { Sheet } from './ui';

export const abreAjudante = (fala = true) => window.dispatchEvent(new CustomEvent('b2-falar', { detail: fala }));
type Fase = 'pronto' | 'ouvindo' | 'gravando' | 'pensando' | 'confirma' | 'resposta';
const EXEMPLOS = ['Entreguei, recebeu a vizinha', 'Não tinha ninguém, deixa para amanhã', 'Anota que o portão é azul', 'Avisa que vou atrasar 20 minutos', 'Deixa o Centro por último', 'Quantas faltam?'];

/** Falar com o B2-Bot para ele fazer. Nada muda sem a pessoa tocar em Sim. */
export function Ajudante({ data }: { data: Data }) {
  const [open, setOpen] = useState(false), [fase, setFase] = useState<Fase>('pronto'), [vivo, setVivo] = useState(''), [q, setQ] = useState(''), [msg, setMsg] = useState(''), [cmd, setCmd] = useState<Cmd | null>(null), [fila, setFila] = useState<{ ate: number; dia?: boolean } | null>(null), [voz, setVoz] = useState(vozAtual), [busy, setBusy] = useState(false);
  const escuta = useRef<Escuta | null>(null), vez = useRef(0);
  const l = useMemo(() => data.deliveries.filter(d => d.date === today() && d.status === 'pendente').sort((a, b) => (a.trip ?? 99) - (b.trip ?? 99) || (a.seq ?? 999) - (b.seq ?? 999)), [data.deliveries]), ref = useRef(l); ref.current = l; const dados = useRef(data); dados.current = data;
  const limpa = () => { vez.current++; escuta.current?.cancela(); escuta.current = null; setFila(null); setCmd(null); setMsg(''); setVivo(''); };
  const fecha = () => { limpa(); cala(); setOpen(false); setFase('pronto'); };
  const ouvir = () => {
    limpa(); acorda(); if (!podeOuvir()) { setFase('resposta'); setMsg('Este celular não deixa o app ouvir. Escreva o pedido aqui embaixo.'); return; }
    const n = vez.current; setFase('ouvindo'); escuta.current = ouve(t => { if (n === vez.current) setVivo(t); }, r => { if (n === vez.current) void chegou(r, n); }, () => { if (n === vez.current) setFase('gravando'); });
  };
  useEffect(() => { if (open) void prepara().then(() => setVoz(vozAtual())); }, [open]);
  // próxima voz da lista; depois da última, sem voz
  const trocaVoz = () => { const l = vozes(), i = voz ? l.findIndex(x => x.id === voz.id) : -1, p = l[i + 1] || null; acorda(); escolheVoz(p?.id || null); setVoz(p); if (p) void prepara().then(() => { if (vozAtual()?.id === p.id) diz('feito2'); }); };
  const ouvirJa = useRef(ouvir); ouvirJa.current = ouvir;
  useEffect(() => { const f = (e: Event) => { setOpen(true); if ((e as CustomEvent).detail !== false) ouvirJa.current(); else { limpa(); setFase('pronto'); } }; addEventListener('b2-falar', f); return () => removeEventListener('b2-falar', f); }, []);
  useEffect(() => { const f = () => { if (document.hidden) escuta.current?.cancela(); }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);

  const responde = (t: string, f?: Parameters<typeof diz>[0]) => { setMsg(t); setFase('resposta'); if (f) diz(f); };
  const chegou = async (r: Ouvido, n: number) => {
    escuta.current = null;
    if ('erro' in r) return responde(r.erro === 'permissao' ? 'O microfone está bloqueado. Libere nas permissões do app, ou escreva o pedido.' : r.erro === 'sem' ? 'Sem internet não consigo ouvir. Escreva o pedido: os mais comuns eu entendo mesmo assim.' : 'Não ouvi nada. Toque no microfone e fale de novo.', r.erro === 'nada' ? 'repete' : undefined);
    if ('texto' in r) { setVivo(r.texto); await pede(r.texto, n); } else await pelaIA('', r.audio, n);
  };
  const aplica = (x: Leitura) => { if (!x) return false; if ('erro' in x) { responde(x.erro, /mais de uma/.test(x.erro) ? 'qual' : undefined); return true; } propoe(x.cmd); return true; };
  const pede = async (t: string, n = vez.current) => { if (!aplica(entende(t, ref.current))) await pelaIA(t, '', n); };
  const pelaIA = async (texto: string, audio: string, n: number) => {
    setFase('pensando'); setMsg(audio ? 'Ouvindo a sua gravação' : 'Entendendo o pedido');
    if (!navigator.onLine) return responde('Sem internet agora. Tente um pedido mais simples, como “entreguei” ou “não tinha ninguém”.');
    const li = ref.current, corpo = JSON.stringify({ texto, audio, paradas: li.map(d => ({ rua: d.street, numero: d.number, bairro: d.district })) });
    try {
      for (let k = 0; k < 3; k++) {
        const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 25000);
        const r = await fetch('/api/agir', { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json' }, body: corpo }).finally(() => clearTimeout(tm)); if (n !== vez.current) return;
        if (r.status === 429) { const j = await r.json().catch(() => ({})), s = Number(j.espera) || 10; if (j.dia) return responde('Hoje já usei toda a minha conversa com a IA; ela volta de madrugada. Os pedidos simples e os botões continuam funcionando.'); if (s > 30) break; setFila({ ate: Date.now() + s * 1000 }); await new Promise(f => setTimeout(f, s * 1000)); setFila(null); if (n !== vez.current) return; continue; }
        if (!r.ok) break;
        const j = await r.json(), ouvi = typeof j.ouvi === 'string' ? j.ouvi.slice(0, 200) : ''; if (ouvi) { setVivo(ouvi); if (aplica(entende(ouvi, li))) return; }
        const c = validaIA(j, li); if (c) return propoe(c);
        if (texto || ouvi) { window.dispatchEvent(new CustomEvent('b2-ask', { detail: texto || ouvi })); return fecha(); }
        break;
      }
    } catch { /* cai na mensagem */ }
    if (n === vez.current) responde('Não entendi direito. Pode dizer de outro jeito?', 'repete');
  };

  const de = (c: Cmd) => 'ids' in c ? ref.current.filter(d => c.ids.includes(d.id)) : [];
  const propoe = (c: Cmd) => {
    const l = ref.current, hoje = periodToday(dados.current);
    if (c.acao === 'faltam') return responde(l.length ? `Faltam ${l.length} ${l.length === 1 ? 'entrega' : 'entregas'}. Você já fez ${hoje.delivered}.` : `Não falta nenhuma. Você fez ${hoje.delivered} hoje.`, 'numeros');
    if (c.acao === 'ganho') return responde(`Até agora: ${brl(hoje.revenue)} de ganho e ${brl(hoje.profit)} de lucro, em ${hoje.delivered} ${hoje.delivered === 1 ? 'entrega' : 'entregas'}.`, 'numeros');
    if (c.acao === 'proxima') { const d = de(c)[0]; return responde(d ? [addrLine(d), d.district, d.customer].filter(Boolean).join(' · ') : 'Não há próxima.', 'proxima'); }
    if (c.acao === 'fechar') { fecha(); return go('inicio/fechar'); }
    if (c.acao === 'abrir') { fecha(); return go(TELAS[c.tela]); }
    if ((c.acao === 'avisar' || c.acao === 'ligar') && !de(c).some(d => c.acao === 'ligar' ? d.phone : temZap(d))) return responde('Esta entrega não tem telefone. Dá para pôr em Entregas, tocando nela e em Editar.');
    setCmd(c); setFase('confirma'); if (c.acao !== 'naodeu' || c.depois !== 'so') diz(c.acao === 'naodeu' ? (c.depois === 'amanha' ? 'amanha' : 'devolver') : c.acao === 'refazer' ? 'ordem' : c.acao === 'waze' || c.acao === 'ligar' ? 'abrir' : c.acao);
  };
  const ds = cmd ? de(cmd) : [], d = ds[0], alvoTxt = d ? addrLine(d) + (ds.length > 1 && cmd?.acao !== 'ordem' ? ` · ${unitsOf(ds)} pacotes` : '') : '';
  const zap = d && cmd?.acao === 'avisar' ? ds.find(temZap) : undefined;
  const titulo = !cmd ? '' : cmd.acao === 'entregue' ? 'Marcar como entregue?' : cmd.acao === 'naodeu' ? (cmd.depois === 'amanha' ? 'Deixar para amanhã?' : cmd.depois === 'devolver' ? 'Separar para devolver à base?' : 'Marcar como não entregue?') : cmd.acao === 'dica' ? 'Guardar esta dica?' : cmd.acao === 'avisar' ? 'Abrir o WhatsApp com esta mensagem?' : cmd.acao === 'ordem' ? `${cmd.nome} ${cmd.lugar === 'fim' ? 'por último' : 'primeiro'}?` : cmd.acao === 'refazer' ? 'Refazer a ordem da rota?' : cmd.acao === 'waze' ? 'Abrir no Waze?' : 'Ligar para o cliente?';
  const extra = !cmd ? '' : cmd.acao === 'entregue' ? (cmd.recebeu ? `Recebeu: ${cmd.recebeu}` : '') : cmd.acao === 'naodeu' ? cmd.motivo : cmd.acao === 'dica' ? `“${cmd.texto}”` : cmd.acao === 'avisar' && zap ? textoAviso(zap, cmd.tipo, cmd.min) : cmd.acao === 'ordem' ? `${ds.length} ${ds.length === 1 ? 'entrega muda' : 'entregas mudam'} de lugar. As outras continuam como estão.` : cmd.acao === 'refazer' ? 'O app recalcula o que falta. A ordem atual é trocada.' : '';
  const link = d && cmd?.acao === 'waze' && d.lat != null ? navLinks({ lat: d.lat, lng: d.lng! }, undefined, d).waze : cmd?.acao === 'ligar' ? telLink(ds.find(x => x.phone)?.phone || '') : zap ? `${waLink(zap.phone)}?text=${encodeURIComponent(extra)}` : '';
  const sim = async () => {
    if (!cmd || busy) return; setBusy(true); const c = cmd;
    // só mexe no que ainda está pendente: pode ter mudado enquanto ela pensava
    const ok = de(c);
    try {
      if ('ids' in c && !ok.length) { responde('Essa entrega já não está pendente.'); return; }
      let desfaz: (() => Promise<void>) | null = null, feito = '';
      if (c.acao === 'entregue') { desfaz = await marcaEntregue(ok, c.recebeu); feito = 'Entregue ✓'; if (!desfaz) { responde('A conta mudou. Nada foi marcado.'); return; } celebrate(ok.reduce((s, x) => s + payFor(x, data), 0)); }
      else if (c.acao === 'naodeu') { desfaz = await marcaNaoDeu(ok, c.motivo, c.depois); feito = c.depois === 'amanha' ? 'Ficou para amanhã' : c.depois === 'devolver' ? 'Separada para devolver' : 'Marcada como não entregue'; }
      else if (c.acao === 'dica') { const antes = ok.map(x => x.dica); await patchMany(ok.map(x => ({ id: x.id, changes: { dica: [x.dica, c.texto].filter(Boolean).join(', ').slice(0, 120) } }))); desfaz = async () => { await patchMany(ok.map((x, i) => ({ id: x.id, changes: { dica: antes[i] } }))); }; feito = 'Dica guardada'; }
      else if (c.acao === 'ordem') {
        const li = ref.current, nova = reordena(li, c.ids, c.lugar), antes = li.map(x => ({ id: x.id, seq: x.seq, trip: x.trip })); setManual(today(), true); liveWhy('ela pediu ao B2-Bot para mudar a ordem');
        await patchMany(nova.map((x, i) => ({ id: x.id, antes: x, changes: { seq: i, trip: li[i].trip ?? 1 } })).filter(x => x.antes.seq !== x.changes.seq || x.antes.trip !== x.changes.trip));
        desfaz = async () => { await patchMany(antes.map(a => ({ id: a.id, changes: { seq: a.seq, trip: a.trip } }))); }; feito = 'Ordem mudada';
      } else if (c.acao === 'refazer') { fecha(); try { sessionStorage.setItem('b2-pede-opt', '1'); } catch { /* */ } go('rotas'); window.dispatchEvent(new Event('b2-refazer')); return; }
      else { if (c.acao === 'avisar' && zap && c.tipo !== 'ausente') void patch<Delivery>(zap.id, { avisadoEm: new Date().toISOString() }); fecha(); return; }
      fecha(); diz(c.acao === 'entregue' ? 'feito2' : 'feito'); const volta = desfaz; toast(feito, 'ok', { label: 'Desfazer', run: () => { void volta(); } });
    } catch { responde('Não consegui fazer agora. Tente pelo botão da tela.'); } finally { setBusy(false); }
  };
  const ouvindo = fase === 'ouvindo' || fase === 'gravando';
  return (
    <Sheet open={open} onClose={fecha} title="Fale com o B2-Bot">
      <div className="ajd">
        {fase === 'pensando' ? <Etapas passos={['Ouvi você', msg, 'Te mostro antes de fazer']} n={1} fila={fila} lento={9} lentoTxt="Este pedido é mais complicado. Mais um instante." />
          : fase === 'confirma' && cmd ? <div className="ajd-c"><h3>{titulo}</h3>{alvoTxt && cmd.acao !== 'ordem' && <b>{alvoTxt}</b>}{d?.customer && cmd.acao !== 'ordem' && <span className="muted">{d.customer}</span>}{extra && <p>{extra}</p>}
            <div className="row"><button className="btn line lg" disabled={busy} onClick={() => { limpa(); setFase('pronto'); diz('cancela'); }}>Não</button>{link ? <a className="btn lime lg grow" href={link} target={cmd.acao === 'ligar' ? undefined : '_blank'} rel="noreferrer" onClick={() => void sim()}><Icon name="check" size={20} /> Sim</a> : <button className="btn lime lg grow" disabled={busy || cmd.acao === 'waze'} onClick={() => void sim()}><Icon name="check" size={20} /> {busy ? 'Fazendo…' : 'Sim'}</button>}</div></div>
            : <><div className="ajd-b"><Bot live act={ouvindo ? 'pensa' : fase === 'resposta' ? 'fala' : 'aceno'} /></div>
              <p className={'ajd-t' + (fase === 'resposta' ? ' r' : '')} aria-live="polite">{ouvindo ? vivo || (fase === 'gravando' ? 'Gravando. Toque de novo quando terminar.' : 'Pode falar…') : fase === 'resposta' ? msg : 'Toque no microfone e diga o que aconteceu.'}</p></>}
        {fase !== 'pensando' && <button className={'ajd-mic' + (ouvindo ? ' on' : '')} aria-label={ouvindo ? 'Terminei de falar' : 'Falar'} onClick={() => ouvindo ? escuta.current?.para() : ouvir()}><Icon name={ouvindo ? 'check' : 'mic'} size={fase === 'confirma' ? 22 : 32} /></button>}
        {(fase === 'pronto' || fase === 'resposta') && <div className="v3-chips">{EXEMPLOS.map(x => <button key={x} onClick={() => { limpa(); setVivo(x); void pede(x); }}>{x}</button>)}</div>}
        {!ouvindo && fase !== 'pensando' && <form className="row" style={{ width: '100%' }} onSubmit={e => { e.preventDefault(); const t = q.trim(); if (!t) return; limpa(); setQ(''); setVivo(t); void pede(t); }}><input className="input grow" value={q} onChange={e => setQ(e.target.value)} placeholder="Ou escreva aqui…" aria-label="Escrever o pedido" /><button className="btn purple" aria-label="Enviar" disabled={!q.trim()}><Icon name="send" size={18} /></button></form>}
        {vozes().length > 0 && <button className="btn ghost sm" onClick={trocaVoz}><Icon name={voz ? 'volume' : 'mute'} size={16} /> {voz ? `Voz: ${voz.nome} · trocar` : 'Sem voz · ligar'}</button>}
      </div>
    </Sheet>
  );
}
