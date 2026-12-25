import { useMemo, useState } from 'react';
import { Toggle } from '../components/ui';
import { Icon } from '../components/Icon';
import { Video } from '../components/Abertura';
import { calmo, setVisual3d, temWebGL, useVisual3d } from '../lib/visual3d';
import { leve, setModo, useLeve, useModo, type Modo } from '../lib/leve';
import { today } from '../lib/format';
import { season, upcoming } from '../lib/season';
import { go } from '../lib/store';
import { playNoel } from '../components/Noel';
import { setNovo, useNovo } from '../novo/novo';
import { Bot, type Act } from '../components/Bot';
import '../components/Tresd.css';
const ACOES: [Act, string][] = [['aceno', 'Boas-vindas'], ['pulo', 'Entrega confirmada'], ['danca', 'Dançando'], ['pensa', 'Pensando'], ['aponta', 'Apontando'], ['entrega', 'Levando pacote'], ['paz', 'Tudo certo'], ['giro', 'Girando']];

/** Visual do app: cada pessoa escolhe no próprio celular. */
export default function Visual3D() {
  const modo = useModo(), lv = useLeve(), nova = useNovo(), on = useVisual3d(), ok = temWebGL();
  const festas = useMemo(() => upcoming(today()), []), [f, setF] = useState<string>(season()?.id || ''), [a, setA] = useState<{ act: Act; n: number }>({ act: 'aceno', n: 1 }), [filme, setFilme] = useState(false); const atual = festas.find(x => x.id === f) || null;
  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="card row between"><div className="grow"><h3>Telas novas</h3><p className="small muted">Já vêm ligadas. Prefere o jeito antigo? Desligue aqui: suas entregas e seus dados são os mesmos.</p></div><Toggle checked={nova} onChange={setNovo} /></div>
      <div className="card row between"><div className="grow"><h3>Carrinho 3D no mapa</h3><p className="small muted">Na rota e na navegação. Se o mapa ficar lento ou a bateria acabar rápido, desligue.</p></div><Toggle checked={on} onChange={x => { if (x && leve()) setModo('completo'); setVisual3d(x); }} /></div>
      <div className="card col" style={{ gap: 10 }}><div><h3>Desempenho</h3><p className="small muted">{modo === 'auto' ? (lv ? 'O modo leve está ligado: este celular é mais simples ou estava travando.' : 'No automático, se o celular travar o app fica leve sozinho.') : lv ? 'Sem 3D e sem enfeites em movimento. Mais rápido e gasta menos bateria.' : 'Todos os efeitos ligados, mesmo se o celular travar.'}</p></div>
        <div className="v3-chips" role="group" aria-label="Desempenho">{([['auto', 'Automático'], ['leve', 'Leve'], ['completo', 'Completo']] as [Modo, string][]).map(([k, t]) => <button key={k} aria-pressed={modo === k} onClick={() => setModo(k)}>{t}</button>)}</div></div>
      {!ok && <div className="callout"><Icon name="info" /><p>Este celular não abre o carrinho 3D no mapa. O resto do visual novo funciona normal.</p></div>}
      <div className="vitrine palco2d" style={atual ? { background: `linear-gradient(${atual.c[0]}, ${atual.c[1]})` } : undefined}><Bot live play={a} /></div>
      <div className="v3-chips" aria-label="Movimento">{ACOES.map(([k, t]) => <button key={k} aria-pressed={a.act === k} onClick={() => setA(x => ({ act: k, n: x.n + 1 }))}>{t}</button>)}</div>
      <div className="v3-chips" aria-label="Abertura"><button aria-pressed={!f} onClick={() => setF('')}>Dia normal</button>{festas.map(x => <button key={x.id} aria-pressed={f === x.id} onClick={() => setF(x.id)}>{x.name}</button>)}</div>
      <button className="btn lime lg" onClick={() => setFilme(true)}><Icon name="play" /> Ver a abertura {atual ? `de ${atual.name}` : 'normal'}</button>
      {season()?.id === 'natal' && <button className="btn soft lg" onClick={playNoel}><Icon name="play" /> Ver o trenó de Natal</button>}
      {on && <button className="btn line" onClick={() => go('rotas')}><Icon name="route" /> Ir para a rota em 3D</button>}
      {calmo() && !lv && <p className="small muted">Seu celular está com "reduzir movimento" ligado, por isso a abertura não toca sozinha.</p>}
      {filme && <Video festa={atual} ver fim={() => setFilme(false)} />}
    </div>
  );
}
