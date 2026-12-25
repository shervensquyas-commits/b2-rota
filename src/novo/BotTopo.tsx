import { Bot } from '../components/Bot';
/** O assistente mora no topo da tela: sempre à mão e sem cobrir nada. */
export function BotTopo({ className = '' }: { className?: string }) {
  return <button className={'bot-topo ' + className} aria-label="Perguntar ao B2-Bot" onClick={() => dispatchEvent(new Event('b2-ask'))}><Bot head live /></button>;
}
