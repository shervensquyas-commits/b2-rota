import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Bot } from './Bot';
import { Icon } from './Icon';
import { compressImage } from './ui';
import { go, toast } from '../lib/store';
import { sendFeedback, type AREAS } from '../lib/feedback';
import { examinar, linhas, pacote, passo, type Exame } from '../lib/diag';
import { getSession } from '../lib/db';

type Caso = { k: string; t: string; icon: string; area: typeof AREAS[number]; ex: string[]; dica: string; ir?: [string, string]; ideia?: boolean };
const CASOS: Caso[] = [
  { k: 'rota', t: 'A rota ficou errada', icon: 'route', area: 'Rotas e mapa', ex: ['pontos', 'ruas', 'gps', 'versao'], dica: 'Quase sempre é um endereço com o ponto no lugar errado. Abra a rota, toque no pino estranho e marque o lugar certo. Depois toque em Refazer.', ir: ['Abrir a rota', 'rotas'] },
  { k: 'lugar', t: 'Endereço no lugar errado', icon: 'pin', area: 'Entregas', ex: ['pontos', 'versao'], dica: 'Abra a entrega, toque no lápis e em “Marcar no mapa”. O app lembra desse ponto para as próximas vezes.', ir: ['Ver entregas', 'entregas'] },
  { k: 'foto', t: 'A foto não leu', icon: 'camera', area: 'Ler a lista (foto/PDF)', ex: ['net', 'ia', 'versao'], dica: 'Tire a foto de frente, com luz e a folha inteira. Se veio pelo WhatsApp, o PDF ou o print lê melhor que a foto da tela.', ir: ['Tentar de novo', 'entregas/lista'] },
  { k: 'gps', t: 'O GPS não funciona', icon: 'locate', area: 'Navegação', ex: ['gps', 'net', 'versao'], dica: 'Ligue a localização precisa do celular e deixe o app aberto na tela durante a navegação.' },
  { k: 'sumiu', t: 'Alguma coisa sumiu', icon: 'cloud', area: 'Conta e equipe', ex: ['net', 'sync', 'espaco', 'versao'], dica: 'Confira se o dia escolhido em Entregas é o certo e se você entrou com a mesma conta de sempre.', ir: ['Ver entregas', 'entregas'] },
  { k: 'trava', t: 'Travou ou não abre', icon: 'alert', area: 'Outro', ex: ['versao', 'espaco', 'erros', 'net', 'sync'], dica: 'Feche o app por completo e abra de novo. As entregas ficam guardadas no celular.' },
  { k: 'outro', t: 'Outra coisa', icon: 'chat', area: 'Outro', ex: ['versao', 'net', 'sync', 'erros'], dica: '' },
  { k: 'ideia', t: 'Tenho uma ideia', icon: 'sparkle', area: 'Outro', ex: [], dica: '', ideia: true },
];
const Fala = ({ children }: { children: ReactNode }) => <div className="bubble bot">{children}</div>;
const COR = { ok: 'check', aviso: 'alert', ruim: 'x' } as const;

/** O diagnóstico em conversa: a pessoa diz o que houve, o app se examina, tenta resolver e, se não der, manda tudo pronto para corrigir. */
export function Conversa({ enviou }: { enviou: () => void }) {
  const [caso, setCaso] = useState<Caso | null>(null), [exame, setExame] = useState<Exame[]>([]);
  const [fase, setFase] = useState<'inicio' | 'examina' | 'resultado' | 'conta' | 'fim' | 'bom'>('inicio');
  const [msg, setMsg] = useState(''), [img, setImg] = useState(''), [busy, setBusy] = useState(false), [foi, setFoi] = useState(true), [ver, setVer] = useState(false), [consertou, setConsertou] = useState(false);
  const fim = useRef<HTMLDivElement>(null), vez = useRef(0), nome = (getSession()?.name || '').split(' ')[0];
  useEffect(() => { if (fase !== 'inicio') fim.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [fase, exame.length]);

  const examina = async (c: Caso) => {
    const n = ++vez.current; setExame([]); setFase('examina');
    const r = await examinar(c.ex, e => { if (n === vez.current) setExame(x => [...x, e]); });
    if (n !== vez.current) return; setExame(r); setFase('resultado');
  };
  const escolhe = (c: Caso) => { setCaso(c); setConsertou(false); passo('contou: ' + c.k); if (c.ideia) setFase('conta'); else void examina(c); };
  const volta = () => { vez.current++; setCaso(null); setExame([]); setMsg(''); setImg(''); setFase('inicio'); };
  // a tela que quebrou manda para cá já com o assunto
  useEffect(() => { let k = ''; try { k = sessionStorage.getItem('b2-conta') || ''; sessionStorage.removeItem('b2-conta'); } catch { /* */ } const c = CASOS.find(x => x.k === k); if (c) escolhe(c); }, []);

  const pick = async (f?: File) => { if (!f) return; try { const b = await compressImage(f, 1000, 0.6); const r = new FileReader(); r.onload = () => setImg(String(r.result)); r.readAsDataURL(b); } catch { toast('Não consegui abrir essa imagem.', 'err'); } };
  const conserta = async (e: Exame) => { setBusy(true); passo('consertar ' + e.k); try { await e.acao!.fn(); setConsertou(true); } catch { toast('Não deu certo. Mande para a equipe.', 'err'); } setBusy(false); };
  const envia = async () => {
    if (!caso || msg.trim().length < 3) return; setBusy(true);
    const ok = await sendFeedback({ kind: caso.ideia ? 'sugestao' : 'problema', area: caso.area, message: (caso.ideia || caso.k === 'outro' ? '' : caso.t + '. ') + msg.trim(), image: img || undefined, screen: caso.ideia ? undefined : JSON.stringify(pacote(caso.k, exame)) });
    setBusy(false); setFoi(ok); setFase('fim'); enviou();
  };
  const ruins = exame.filter(e => e.nivel !== 'ok'), p = caso && !caso.ideia && fase === 'conta' ? pacote(caso.k, exame) : null;

  return (
    <div className="card conv">
      <div className="conv-topo"><div className="conv-bot"><Bot live act={fase === 'examina' ? 'pensa' : undefined} play={{ act: fase === 'bom' ? 'danca' : 'aceno', n: fase === 'bom' ? 2 : 1 }} /></div><div><h3>O que aconteceu{nome ? `, ${nome}` : ''}?</h3><p className="small muted">Eu examino o app na hora e tento resolver com você.</p></div></div>
      {fase === 'inicio' && <div className="conv-casos">{CASOS.map(c => <button key={c.k} type="button" onClick={() => escolhe(c)}><Icon name={c.icon} size={22} /><span>{c.t}</span></button>)}</div>}
      {caso && <div className="chat" aria-live="polite">
        <div className="bubble me">{caso.t}</div>
        {!caso.ideia && <>
          <Fala>{fase === 'examina' ? 'Deixa eu dar uma olhada…' : ruins.length ? 'Olhei tudo. Achei isto:' : 'Olhei tudo e, por aqui, está em ordem.'}</Fala>
          <ul className="conv-exame">{exame.map(e => <li key={e.k} className={e.nivel}><span className="conv-ic"><Icon name={COR[e.nivel]} size={14} /></span><div><b>{e.nome}</b><span>{e.txt}</span>{e.acao && fase === 'resultado' && <button className="btn purple sm" disabled={busy} onClick={() => conserta(e)}>{e.acao.t}</button>}</div></li>)}{fase === 'examina' && <li className="indo"><span className="conv-ic" /><div><b>Conferindo…</b></div></li>}</ul>
        </>}
        {fase === 'resultado' && <>
          {caso.dica && <Fala>{caso.dica}{caso.ir && <><br /><button className="btn soft sm" style={{ marginTop: 8 }} onClick={() => go(caso.ir![1])}>{caso.ir[0]} <Icon name="right" size={16} /></button></>}</Fala>}
          <Fala>{consertou ? 'Pronto, fiz a minha parte. Resolveu?' : 'Isso resolveu?'}</Fala>
          <div className="row conv-sn"><button className="btn soft" onClick={() => { passo('resolveu: ' + caso.k); setFase('bom'); }}><Icon name="check" size={18} /> Resolveu</button><button className="btn lime grow" onClick={() => setFase('conta')}>Não resolveu</button></div>
        </>}
        {fase === 'conta' && <>
          <Fala>{caso.ideia ? 'Oba! Me conta a sua ideia.' : 'Então me conta com as suas palavras. O exame vai junto e você não precisa explicar a parte técnica.'}</Fala>
          <textarea className="input" rows={4} value={msg} onChange={e => setMsg(e.target.value)} aria-label="Conte o que aconteceu" placeholder={caso.ideia ? 'Ex.: avisar quando estou perto da próxima entrega' : 'Ex.: a entrega 7 foi para o outro lado da cidade'} />
          <div className="row wrap" style={{ gap: 10 }}><label className="btn soft sm" style={{ cursor: 'pointer' }}><Icon name="camera" size={16} /> {img ? 'Trocar imagem' : 'Juntar print'}<input type="file" accept="image/*" hidden onChange={e => void pick(e.target.files?.[0])} /></label>{img && <><img src={img} alt="Print anexado" style={{ height: 56, borderRadius: 8 }} /><button className="btn ghost sm" onClick={() => setImg('')}>Tirar</button></>}</div>
          <button className="btn lime lg block" disabled={busy || msg.trim().length < 3} onClick={envia}>{busy ? 'Enviando…' : 'Enviar'} <Icon name="send" size={18} /></button>
          <p className="tiny muted" style={{ margin: 0 }}>Vai junto: seu nome, e-mail, tipo de celular{p ? ', o exame e as últimas telas que você abriu' : ''}. Não vão clientes, endereços nem a sua posição, a não ser que você escreva ou apareçam no print. {p && <button className="conv-ver" onClick={() => setVer(!ver)}>{ver ? 'Esconder' : 'Ver o que vai'}</button>}</p>
          {p && ver && <pre className="conv-pre">{`Versão ${p.build} · tela ${p.tela} · rede ${p.rede} · memória ${p.memoria}\n${linhas(p.trilha)}`}</pre>}
        </>}
        {fase === 'fim' && <Fala>{foi ? <>Recebi! 💜 Já está com a equipe{caso.ideia ? '' : ', com o exame pronto para corrigir'}. A resposta aparece aqui no app.</> : <>Você está sem internet. Guardei e envio sozinho quando o sinal voltar.</>}</Fala>}
        {fase === 'bom' && <Fala>Que bom! Se voltar a acontecer, é só me chamar.</Fala>}
      </div>}
      {fase !== 'inicio' && <button className="btn ghost sm" style={{ alignSelf: 'center' }} onClick={volta}>{fase === 'fim' || fase === 'bom' ? 'Contar outra coisa' : 'Voltar ao começo'}</button>}
      <div ref={fim} />
    </div>
  );
}
