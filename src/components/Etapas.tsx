import { useEffect, useState } from 'react';
import { Bot } from './Bot';
import { Icon } from './Icon';

/** O que o app está fazendo agora, passo a passo. `n` é o passo em curso; `fila` conta os segundos de espera. */
export function Etapas({ passos, n, detalhe, pct, fila, lento = 25, lentoTxt }: { passos: string[]; n: number; detalhe?: string; pct?: number; fila?: { ate: number; dia?: boolean } | null; lento?: number; lentoTxt?: string }) {
  const [, bate] = useState(0), [ini] = useState(Date.now);
  useEffect(() => { const i = setInterval(() => bate(x => x + 1), 1000); return () => clearInterval(i); }, []);
  const falta = fila ? Math.ceil((fila.ate - Date.now()) / 1000) : 0, s = (Date.now() - ini) / 1000;
  const aviso = fila?.dia ? 'A leitura rápida acabou por hoje e volta de madrugada. Vou ler aqui no celular: demora mais, e vale conferir os endereços.'
    : falta > 0 ? `Tem fila agora, mas está tudo certo. Continuo sozinho em ${falta} s. É só deixar a tela aberta.`
      : s > lento ? lentoTxt || 'Está demorando um pouco mais que o normal, mas continua andando.' : '';
  return <div className="etapas" role="status" aria-live="polite">
    <div className="etapas-b"><Bot act={falta > 0 ? 'pensa' : 'aponta'} /></div>
    <ol>{passos.map((p, i) => <li key={p} className={i < n ? 'ok' : i === n ? 'vez' : ''}><span>{i < n ? <Icon name="check" size={15} /> : i === n ? <i className="spin" /> : null}</span><div><b>{p}</b>{i === n && detalhe && <small>{detalhe}</small>}</div></li>)}</ol>
    {pct != null && <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: pct + '%', transition: 'width .4s ease' }} /></div>}
    {aviso && <p className="etapas-av"><Icon name={falta > 0 || fila?.dia ? 'clock' : 'info'} size={17} /> {aviso}</p>}
  </div>;
}
