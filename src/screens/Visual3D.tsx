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
import { Anel, type Cartaz } from '../components/Anel';
import '../components/Tresd.css';
const ACOES: [Act, string][] = [['aceno', 'Boas-vindas'], ['pulo', 'Entrega confirmada'], ['danca', 'Dançando'], ['pensa', 'Pensando'], ['aponta', 'Apontando'], ['entrega', 'Levando pacote'], ['paz', 'Tudo certo'], ['giro', 'Girando']];

/** Visual do app: cada pessoa escolhe no próprio celular. */
export default function Visual3D() {
  const nova = useNovo(), on = useVisual3d(), ok = temWebGL();
  const festas = useMemo(() => upcoming(today()), []), [f, setF] = useState<string>(season()?.id || ''), [a, setA] = useState<{ act: Act; n: number }>({ act: 'aceno', n: 1 }), [filme, setFilme] = useState(false); const atual = festas.find(x => x.id === f) || null;
  const itens = useMemo<Cartaz[]>(() => [{ id: '', nome: 'Dia normal', data: 'O ano todo', img: '/media/capas/b2.webp', cor: '#a56bff' }, ...festas.map(x => ({ id: x.id, nome: x.name, data: new Date(x.day + 'T12:00:00').toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' }), img: `/media/capas/${x.img}.webp`, cor: x.tint[0] }))], [festas]);
  return (
    <div className="col" style={{ gap: 14 }}>
      <Anel itens={itens} atual={Math.max(0, itens.findIndex(x => x.id === f))} muda={i => setF(itens[i].id)} abre={() => setFilme(true)} />
      <div className="card row between"><div className="grow"><h3>Telas novas</h3><p className="small muted">Já vêm ligadas. Prefere o jeito antigo? Desligue aqui: suas entregas e seus dados são os mesmos.</p></div><Toggle checked={nova} onChange={setNovo} /></div>
      <div className="card row between"><div className="grow"><h3>Carrinho 3D no mapa</h3><p className="small muted">Na rota e na navegação. Se o mapa ficar lento ou a bateria acabar rápido, desligue.</p></div><Toggle checked={on} onChange={x => setVisual3d(x)} /></div>
      {!ok && <div className="callout"><Icon name="info" /><p>Este celular não abre o carrinho 3D no mapa. O resto do visual novo funciona normal.</p></div>}
      <div className="vitrine palco2d" style={atual ? { background: `linear-gradient(${atual.c[0]}, ${atual.c[1]})` } : undefined}><Bot live play={a} /></div>
      <div className="v3-chips" aria-label="Movimento">{ACOES.map(([k, t]) => <button key={k} aria-pressed={a.act === k} onClick={() => setA(x => ({ act: k, n: x.n + 1 }))}>{t}</button>)}</div>
      {season()?.id === 'natal' && <button className="btn soft lg" onClick={playNoel}><Icon name="play" /> Ver o trenó de Natal</button>}
      {on && <button className="btn line" onClick={() => go('rotas')}><Icon name="route" /> Ir para a rota em 3D</button>}
      {calmo() && <p className="small muted">Seu celular está com "reduzir movimento" ligado, por isso a abertura não toca sozinha.</p>}
      {filme && <Video festa={atual} ver fim={() => setFilme(false)} />}
    </div>
  );
}
