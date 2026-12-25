import { useEffect, useRef, useState } from 'react';
import { brl } from '../lib/format';
import { calma } from './novo';

/** Última entrega do dia: o carro cruza a chegada e aparece o resumo. Sem internet, fica a última imagem. */
export function Chegou({ feitas, falhou, ganho, nome, fim }: { feitas: number; falhou: number; ganho: number; nome: string; fim: () => void }) {
  const [src, setSrc] = useState(''), [resumo, setResumo] = useState(calma), botao = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (calma()) return; let vivo = true, url = ''; const t = setTimeout(() => setResumo(true), 3000);
    void fetch('/media/abertura/chegada.mp4?v=1').then(r => { if (!r.ok || !/video/.test(r.headers.get('content-type') || '')) throw Error('filme'); return r.blob(); }).then(b => { url = URL.createObjectURL(b); if (vivo) setSrc(url); }).catch(() => { if (vivo) setResumo(true); });
    return () => { vivo = false; clearTimeout(t); if (url) URL.revokeObjectURL(url); };
  }, []);
  useEffect(() => { if (resumo) botao.current?.focus({ preventScroll: true }); }, [resumo]);
  return (
    <div className="chegou" role="dialog" aria-label="Rota do dia fechada" onClick={() => setResumo(true)}>
      {(resumo || !src) && <img src="/media/novo/chegada.webp" alt="" style={{ opacity: resumo ? 1 : 0 }} />}{src && <video src={src} autoPlay muted playsInline onEnded={() => setResumo(true)} />}
      {resumo && <div className="chegou-c"><h2>{falhou ? 'Lista do dia fechada!' : 'Tudo entregue!'}</h2><p>{falhou ? `${falhou === 1 ? 'A que não deu' : 'As que não deram'} ${falhou === 1 ? 'fica' : 'ficam'} para depois.` : `Mandou muito bem, ${nome}.`}</p>
        <div className="chegou-n"><div><b>{feitas}</b><span>{feitas === 1 ? 'entregue' : 'entregues'}</span></div><div><b>{falhou}</b><span>não deu</span></div><div><b>{brl(ganho)}</b><span>ganhos</span></div></div>
        <button ref={botao} className="btn lime lg block" onClick={e => { e.stopPropagation(); fim(); }}>Fechar o dia</button></div>}
    </div>
  );
}
