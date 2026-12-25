import { Icon } from '../components/Icon';
import { go } from '../lib/store';

const MODOS = [
  ['lista', 'entregas/lista', 'list', 'Lista', 'Foto ou PDF da rota inteira'],
  ['etiqueta', 'entregas/nova/foto', 'camera', 'Etiqueta', 'Foto de um pacote'],
  ['escrever', 'entregas/nova', 'edit', 'Escrever', 'Digite o endereço'],
] as const;
export type Modo = typeof MODOS[number][0];

/** As três formas de adicionar, sempre na mesma ordem e com o mesmo nome em todo o app. */
export const Entradas = () => <div className="entradas">{MODOS.map(([id, to, ic, nome, sub]) => <button key={id} className={id} onClick={() => go(to)}><Icon name={ic} size={26} /><b>{nome}</b><span>{sub}</span></button>)}</div>;
/** Troca de forma dentro da tela "Adicionar". */
export const TrocaModo = ({ modo }: { modo: Modo }) => <div className="seg modos" role="group" aria-label="Como adicionar">{MODOS.map(([id, to, ic, nome]) => <button key={id} className={id === modo ? 'on' : ''} aria-pressed={id === modo} onClick={() => id !== modo && location.replace('#' + to)}><Icon name={ic} size={18} />{nome}</button>)}</div>;
