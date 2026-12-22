import { Icon } from './Icon';

/** Quantos pacotes neste endereço: botões grandes, para acertar com uma mão. */
export function Packs({ value, onChange, small }: { value: number; onChange: (n: number) => void; small?: boolean }) {
  const n = Math.max(1, Math.round(value || 1));
  return (
    <span className={'packs' + (small ? ' sm' : '')} role="group" aria-label="Quantidade de pacotes" onClick={e => { e.stopPropagation(); e.preventDefault(); }}>
      <button type="button" aria-label="Menos um pacote" disabled={n <= 1} onClick={() => onChange(n - 1)}>−</button>
      <b><Icon name="box" size={small ? 13 : 18} /> {n}{small ? '' : n === 1 ? ' pacote' : ' pacotes'}</b>
      <button type="button" aria-label="Mais um pacote" onClick={() => onChange(n + 1)}>+</button>
    </span>
  );
}
