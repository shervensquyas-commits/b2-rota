import { useEffect, useMemo, useRef, useState } from 'react';
import { MapView } from '../components/MapView';
import { Icon } from '../components/Icon';
import { toast } from '../lib/store';
import { supabase } from '../lib/sync';
import { BUILD } from '../lib/version';
import { limpaEv, resumo, type LStop } from '../lib/liveCore';

// Painel "Ao vivo": quem aceitou, onde está, a rota e cada mudança com a hora e o motivo.
type Pos = { la?: number; ln?: number; acc?: number; v?: number | null; b?: number | null; t?: number; erro?: string; tela?: string; fila?: number; build?: string };
type Row = { id: string; status: 'convidada' | 'ativa' | 'recusada' | 'parada'; invited: string; decided: string | null; expires: string | null; seen: string | null; pos: Pos | null; route: { day: string; stops: LStop[] } | null };
type Ev = { id: number; at: string; kind: string; info: any };
type U = { id: string; email: string; name: string | null; admin: boolean };
const hms = (s: string) => new Date(s).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const ago = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `${s} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`; };
const ST: Record<Row['status'], string> = { convidada: 'à espera da resposta', ativa: 'ao vivo', recusada: 'não aceitou', parada: 'encerrado' };

function text(e: Ev): { i: string; t: string; d?: string; bad?: boolean } {
  const x = e.info || {};
  switch (e.kind) {
    case 'ordem': { const p = [x.moved && `${x.moved} mudaram de lugar`, x.added && `${x.added} novas`, x.removed && `${x.removed} saíram`, x.pins && `${x.pins} com ponto corrigido`].filter(Boolean).join(' · '); return { i: 'route', t: (x.moved ? 'A ordem mudou: ' : 'A lista mudou: ') + (x.why || ''), d: p + (x.moved ? `\nAntes: ${(x.from || []).join(' → ')}\nAgora: ${(x.to || []).join(' → ')}` : ''), bad: !!x.moved }; }
    case 'entregue': return { i: 'check', t: 'Entregue: ' + x.a, d: x.era > 1 ? `Era a ${x.era}ª da lista: ela pulou a ordem do app.` : undefined };
    case 'falhou': return { i: 'x', t: 'Não entregue: ' + x.a };
    case 'gps': return x.erro ? { i: 'locate', t: 'GPS ' + x.erro, bad: true } : { i: 'locate', t: x.bom ? `GPS bom de novo (${x.m} m)` : `GPS impreciso (${x.m} m)`, bad: !x.bom };
    case 'internet': return { i: x.on ? 'cloud' : 'wifiOff', t: x.on ? 'Internet voltou' : 'Ficou sem internet', bad: !x.on };
    case 'navegar': return { i: 'nav', t: x.on ? 'Abriu a navegação' : 'Saiu da navegação' };
    case 'aviso': return { i: 'alert', t: 'O app avisou: ' + x.t, bad: true };
    case 'saiu': return { i: 'nav', t: `Foi para o ${x.para}` + (x.a ? ': ' + x.a : '') };
    case 'voltou': return { i: 'phone', t: x.de === 'outro app' ? `Voltou ao app (${ago((x.s || 0) * 1000)} com a tela apagada ou em outro app)` : `Voltou ao app (${ago((x.s || 0) * 1000)} no ${x.de})` };
    case 'leve': return { i: 'alert', t: 'O celular travou: modo leve ligado sozinho', bad: true };
    case 'app': return { i: 'phone', t: 'Abriu o app', d: `Versão ${x.v}` };
    case 'aceitou': return { i: 'check', t: 'Aceitou compartilhar' };
    case 'recusou': return { i: 'x', t: 'Não quis compartilhar' };
    case 'parou': return { i: 'x', t: 'Parou de compartilhar' };
    default: return { i: 'info', t: e.kind };
  }
}

export function AoVivo({ users }: { users: U[] }) {
  const [rows, setRows] = useState<Row[] | null>(null); const [err, setErr] = useState(''); const [sel, setSel] = useState<string | null>(null);
  const [ev, setEv] = useState<Ev[]>([]); const [only, setOnly] = useState(false); const [skew, setSkew] = useState(0); const [, tick] = useState(0); const last = useRef(0);
  const load = async () => {
    if (document.visibilityState !== 'visible') return;
    const { data, error } = await supabase!.rpc('admin_live').then(x => x, (e: any) => ({ data: null, error: { message: String(e?.message || e) } }));
    if (error) return setErr(/function|schema cache/i.test(error.message) ? 'Falta ativar o Ao vivo no servidor.' : 'Sem conexão ao servidor. Tento de novo sozinho.');
    setErr(''); setRows((data as any).list); setSkew(Date.now() - +new Date((data as any).now));
  };
  useEffect(() => { void load(); const t = setInterval(() => void load(), 5000), s = setInterval(() => tick(n => n + 1), 1000); return () => { clearInterval(t); clearInterval(s); }; }, []);
  useEffect(() => { if (!sel && rows) setSel(rows.find(r => r.status === 'ativa')?.id ?? null); }, [rows, sel]);
  useEffect(() => {
    if (!sel) return; let ok = true; last.current = 0; setEv([]);
    const f = async () => { if (document.visibilityState !== 'visible') return; const { data } = await supabase!.rpc('admin_live_events', { p_user: sel, p_after: last.current }); const l = (data as Ev[]) || []; if (!ok || !l.length) return; last.current = l[0].id; setEv(o => [...l, ...o.filter(x => !l.some(y => y.id === x.id))].slice(0, 400)); };
    void f(); const t = setInterval(() => void f(), 5000); return () => { ok = false; clearInterval(t); };
  }, [sel]);
  const act = async (fn: string, id: string, msg: string) => { const { error } = await supabase!.rpc(fn, { p_user: id }); toast(error ? error.message : msg, error ? 'err' : 'ok'); void load(); };
  const r = rows?.find(x => x.id === sel), p = r?.pos, nm = (id: string) => { const u = users.find(x => x.id === id); return u?.name || u?.email || 'Pessoa'; };
  const silent = r?.seen ? Date.now() - skew - +new Date(r.seen) : 0, lost = r?.status === 'ativa' && (!r.seen || silent > 45000);
  const stops = r?.route?.stops || [], left = stops.filter(s => s.st === 'pendente'), limpo = useMemo(() => limpaEv([...ev].reverse()).reverse(), [ev]), dia = useMemo(() => resumo([...ev].reverse()), [ev]), shown = limpo.filter(e => !only || text(e).bad);
  const ida = ev.find(e => ['saiu', 'voltou', 'app'].includes(e.kind)), fora = lost && ida?.kind === 'saiu' ? ida : null;
  const flips = ev.filter(e => e.kind === 'ordem' && e.info?.moved).length;
  return (
    <>
      <div className="card">
        <h3>Ao vivo</h3>
        <p className="small muted">Mande o convite. A pessoa vê no app e decide. Funciona com o app dela aberto na tela e termina sozinho em 12 horas.</p>
        {err && <div className="callout warn"><Icon name="alert" /><p>{err}</p></div>}
        {users.map(u => { const x = rows?.find(k => k.id === u.id), a = x?.status === 'ativa'; return (
          <div key={u.id} className={'live-row' + (sel === u.id ? ' on' : '')}>
            <button className="grow" onClick={() => setSel(u.id)}><b>{u.name || u.email}</b><span className={a ? 'good' : ''}>{x ? ST[x.status] + (x.status === 'convidada' ? `, enviado às ${hms(x.invited).slice(0, 5)}` : '') : 'sem convite'}</span></button>
            {a || x?.status === 'convidada' ? <button className="btn ghost sm" onClick={() => void act('admin_live_end', u.id, a ? 'Encerrado' : 'Convite cancelado')}>{a ? 'Encerrar' : 'Cancelar'}</button> : <button className="btn lime sm" disabled={!rows} onClick={() => void act('admin_live_invite', u.id, 'Convite enviado. Aparece no app dela em até 1 minuto.')}>Convidar</button>}
          </div>); })}
      </div>
      {r?.status === 'ativa' && (
        <div className="card col">
          <div className="row between wrap"><h3>{nm(r.id)}</h3><span className={'chip ' + (lost ? 'warn' : 'good')}>{fora ? `no ${fora.info.para} há ${ago(silent)}` : !r.seen ? 'à espera do primeiro sinal' : lost ? `sem sinal há ${ago(silent)}` : `sinal há ${ago(silent)}`}</span></div>
          {fora && <div className="callout"><Icon name="nav" /><p>{fora.info.a ? `Indo para ${fora.info.a}. ` : ''}O celular corta o GPS do B2 Rota enquanto ela usa outro app. O mapa atualiza quando ela voltar.</p></div>}
          {lost && !fora && r.seen && <p className="small muted" style={{ margin: 0 }}>O app dela está fechado, em segundo plano (Waze, por exemplo) ou sem internet. O mapa mostra a última posição.</p>}
          <div className="live-kpis">
            <div><span>GPS</span><b className={p?.erro || (p?.acc ?? 0) > 120 ? 'bad' : ''}>{p?.erro || (p?.acc != null ? `${p.acc} m` : '—')}</b></div>
            <div><span>Velocidade</span><b>{p?.v != null ? `${p.v} km/h` : '—'}</b></div>
            <div><span>Faltam</span><b>{left.length} de {stops.length}</b></div>
            <div><span>Por enviar</span><b className={(p?.fila ?? 0) > 10 ? 'bad' : ''}>{p?.fila ?? '—'}</b></div>
            <div><span>Tela</span><b>{p?.tela || '—'}</b></div>
            <div><span>Versão</span><b className={p?.build && p.build !== BUILD ? 'bad' : ''}>{p?.build ? (p.build === BUILD ? 'mais recente' : 'antiga') : '—'}</b></div>
          </div>
          {flips >= 5 && <div className="callout warn"><Icon name="alert" /><p>A ordem já mudou {flips} vezes. Veja abaixo o motivo de cada uma.</p></div>}
          <MapView className="live-map" fitKey={r.id + (p?.la ? 1 : 0) + stops.length} car={p?.la != null ? { lat: p.la, lng: p.ln!, bearing: p.b || 0 } : null}
            pins={stops.filter(s => s.la != null).map(s => { const i = left.indexOf(s); return { id: s.id, lat: s.la!, lng: s.ln!, label: s.st === 'entregue' ? '✓' : i < 0 ? '!' : String(i + 1), cls: i < 0 ? 'done' : i === 0 ? 'next' : '', title: s.a } as any; })} />
          <details><summary><b>Rota dela agora</b> · próxima: {left[0]?.a || 'nenhuma'}</summary><ol className="live-list">{left.map(s => <li key={s.id}>{s.a}{s.la == null ? ' (sem ponto no mapa)' : s.g === 'cep' || s.g === 'rua' ? ' (ponto aproximado)' : ''}</li>)}</ol></details>
        </div>)}
      {sel && dia && (
        <div className="card col">
          <div className="row between wrap"><h3>Resumo {nm(sel)}</h3><span className="chip">{new Date(dia.inicio).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} · {hms(new Date(dia.inicio).toISOString()).slice(0, 5)} às {hms(new Date(dia.fim).toISOString()).slice(0, 5)}</span></div>
          <div className="live-kpis">
            <div><span>Entregues</span><b>{dia.ok}</b></div><div><span>Não deu</span><b>{dia.nao}</b></div><div><span>Por parada</span><b>{dia.porParada == null ? '—' : `${dia.porParada.toFixed(1).replace('.', ',')} min`}</b></div>
            <div><span>Fora da ordem</span><b>{dia.pulou}</b></div><div><span>Ordem refeita</span><b>{dia.otimizou}</b></div><div><span>Problemas</span><b className={dia.problemas ? 'bad' : ''}>{dia.problemas}</b></div>
          </div>
          <details><summary><b>Paradas mais demoradas</b></summary><ol className="live-list">{[...dia.paradas].filter(x => x.min != null).sort((a, b) => b.min! - a.min!).slice(0, 5).map((x, i) => <li key={i}>{x.a} · {Math.round(x.min!)} min desde a anterior{x.ok ? '' : ' (não entregue)'}</li>)}</ol></details>
        </div>)}
      {sel && ev.length > 0 && (
        <div className="card col">
          <div className="row between wrap"><h3>O que aconteceu</h3><label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={only} onChange={e => setOnly(e.target.checked)} /> só problemas</label></div>
          {!shown.length && <p className="small muted">Nenhum problema registrado.</p>}
          {shown.map(e => { const t = text(e); return <div key={e.id} className={'live-ev' + (t.bad ? ' bad' : '')}><Icon name={t.i as any} size={16} /><div><b>{t.t}</b>{t.d && <p>{t.d}</p>}</div><time>{hms(e.at)}</time></div>; })}
        </div>)}
    </>
  );
}
