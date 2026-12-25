import { useMemo, useState } from 'react';
import { Toggle } from '../components/ui';
import { Icon } from '../components/Icon';
import { Video } from '../components/Abertura';
import { calmo, setVisual3d, temWebGL, useVisual3d } from '../lib/visual3d';
import { today } from '../lib/format';
import { season, upcoming } from '../lib/season';
import { go } from '../lib/store';
import { playNoel } from '../components/Noel';
import { setNovo, useNovo } from '../novo/novo';
import { Bot, type Act } from '../components/Bot';
import '../components/Tresd.css';
const ACOES: [Act, string][] = [['aceno', 'Boas-vindas'], ['pulo', 'Entrega confirmada'], ['danca', 'Dançando'], ['pensa', 'Pensando'], ['aponta', 'Apontando'], ['entrega', 'Levando pacote'], ['paz', 'Tudo certo'], ['giro', 'Girando']];

/** Só para o administrador, enquanto o visual 3D está em teste. */
export default function Visual3D() {
  const nova = useNovo(), on = useVisual3d(), ok = temWebGL();
  const festas = useMemo(() => upcoming(today()), []), [f, setF] = useState<string>(season()?.id || ''), [a, setA] = useState<{ act: Act; n: number }>({ act: 'aceno', n: 1 }), [filme, setFilme] = useState(false); const atual = festas.find(x => x.id === f) || null;
  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="card row between"><div className="grow"><h3>Telas novas neste celular</h3><p className="small muted">Barra, Início, Rota, Navegação, Entregas, Financeiro, Garagem e Perfil. As entregas e os dados são os mesmos: pode ligar e desligar quando quiser.</p></div><Toggle checked={nova} onChange={setNovo} /></div>
      <div className="card row between"><div className="grow"><h3>Visual 3D neste celular</h3><p className="small muted">Carrinho 3D no mapa e na navegação, e abertura animada. As entregadoras continuam com o visual normal.</p></div><Toggle checked={on} onChange={x => setVisual3d(x)} /></div>
      {!ok && <div className="callout"><Icon name="info" /><p>Este celular não abre o carrinho 3D no mapa. O resto do visual novo funciona normal.</p></div>}
      <div className="vitrine palco2d" style={atual ? { background: `linear-gradient(${atual.c[0]}, ${atual.c[1]})` } : undefined}><Bot live play={a} /></div>
      <div className="v3-chips" aria-label="Movimento">{ACOES.map(([k, t]) => <button key={k} aria-pressed={a.act === k} onClick={() => setA(x => ({ act: k, n: x.n + 1 }))}>{t}</button>)}</div>
      <div className="v3-chips" aria-label="Abertura"><button aria-pressed={!f} onClick={() => setF('')}>Dia normal</button>{festas.map(x => <button key={x.id} aria-pressed={f === x.id} onClick={() => setF(x.id)}>{x.name}</button>)}</div>
      <button className="btn lime lg" onClick={() => setFilme(true)}><Icon name="play" /> Ver a abertura {atual ? `de ${atual.name}` : 'normal'}</button>
      {season()?.id === 'natal' && <button className="btn soft lg" onClick={playNoel}><Icon name="play" /> Ver o trenó de Natal</button>}
      {on && <button className="btn line" onClick={() => go('rotas')}><Icon name="route" /> Ir para a rota em 3D</button>}
      {calmo() && <p className="small muted">Seu celular está com "reduzir movimento" ligado, por isso a abertura não toca sozinha.</p>}
      {filme && <Video festa={atual} ver fim={() => setFilme(false)} />}
    </div>
  );
}
