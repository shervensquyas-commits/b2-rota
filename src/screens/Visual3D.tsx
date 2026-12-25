import { useEffect, useMemo, useRef, useState } from 'react';
import { Toggle } from '../components/ui';
import { Icon } from '../components/Icon';
import { Video } from '../components/Abertura';
import { calmo, setVisual3d, temWebGL, useVisual3d } from '../lib/visual3d';
import { today } from '../lib/format';
import { season, upcoming } from '../lib/season';
import { go } from '../lib/store';
import { setNovo, useNovo } from '../novo/novo';
import type { Acao } from '../tresd/bot3d';
import '../components/Tresd.css';
const ACOES: [Acao, string][] = [['pose', 'Pose oficial'], ['aceno', 'Boas-vindas'], ['joinha', 'Em espera'], ['pensa', 'Pensando'], ['entregou', 'Entrega confirmada'], ['festeja', 'Meta atingida'], ['triste', 'Não entregue'], ['descansa', 'Em descanso'], ['atencao', 'Atenção'], ['corre', 'Correndo'], ['carrega', 'Levando pacote'], ['danca', 'Dançando'], ['aponta', 'Apontando'], ['procura', 'Procurando']];

/** Só para o administrador, enquanto o visual 3D está em teste. */
export default function Visual3D() {
  const nova = useNovo(), on = useVisual3d(), ok = temWebGL(), box = useRef<HTMLDivElement>(null), v = useRef<ReturnType<typeof import('../tresd/vitrine').criaVitrine> | null>(null);
  const festas = useMemo(() => upcoming(today()), []), [f, setF] = useState<string>(season()?.id || ''), [a, setA] = useState<Acao>('pose'), [filme, setFilme] = useState(false), [erro, setErro] = useState(!ok); const atual = festas.find(x => x.id === f) || null;
  useEffect(() => { if (!ok) return; let vivo = true; void import('../tresd/vitrine').then(m => { if (!vivo || !box.current) return; v.current = m.criaVitrine(box.current); v.current.faz(a); v.current.veste(atual); }).catch(() => setErro(true)); return () => { vivo = false; v.current?.dispose(); v.current = null; }; }, []);
  useEffect(() => { v.current?.veste(atual); }, [f]); useEffect(() => { v.current?.faz(a); }, [a]);
  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="card row between"><div className="grow"><h3>Telas novas neste celular</h3><p className="small muted">Barra, Início, Rota, Navegação, Entregas, Financeiro, Garagem e Perfil. As entregas e os dados são os mesmos: pode ligar e desligar quando quiser.</p></div><Toggle checked={nova} onChange={setNovo} /></div>
      <div className="card row between"><div className="grow"><h3>Visual 3D neste celular</h3><p className="small muted">Carrinho 3D no mapa e na navegação, e abertura animada. As entregadoras continuam com o visual normal.</p></div><Toggle checked={on} onChange={x => setVisual3d(x)} /></div>
      {erro ? <div className="callout"><Icon name="info" /><p>Este aparelho não conseguiu abrir o 3D. O app continua no visual normal.</p></div> : <>
        <div ref={box} className="vitrine" role="img" aria-label="B2-Bot em 3D. Arraste para girar." style={atual ? { background: `linear-gradient(${atual.c[0]}, ${atual.c[1]})` } : undefined} />
        <div className="v3-chips" aria-label="Roupa"><button aria-pressed={!f} onClick={() => setF('')}>Dia normal</button>{festas.map(x => <button key={x.id} aria-pressed={f === x.id} onClick={() => setF(x.id)}>{x.name}</button>)}</div>
        <div className="v3-chips" aria-label="Movimento">{ACOES.map(([k, t]) => <button key={k} aria-pressed={a === k} onClick={() => setA(k)}>{t}</button>)}</div>
        <button className="btn lime lg" onClick={() => setFilme(true)}><Icon name="play" /> Ver a abertura {atual ? `de ${atual.name}` : 'normal'}</button></>}
      {on && <button className="btn line" onClick={() => go('rotas')}><Icon name="route" /> Ir para a rota em 3D</button>}
      {calmo() && <p className="small muted">Seu celular está com "reduzir movimento" ligado, por isso a abertura não toca sozinha.</p>}
      {filme && <Video festa={atual} ver fim={() => setFilme(false)} />}
    </div>
  );
}
