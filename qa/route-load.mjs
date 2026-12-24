// Carrega os ficheiros reais de src/lib em Node (>= 22.18, TypeScript apagável), trocando só os módulos indicados.
// Sem rede, GPS, IndexedDB, credenciais ou dados reais: fetch falha sempre.
import { registerHooks } from 'node:module';

export const SRC = new URL('../src/', import.meta.url);
export const lib = name => import(new URL(`lib/${name}.ts`, SRC).href);

export function setup(stubs) {
  globalThis.__qaStubs = stubs;
  globalThis.fetch = async () => { throw new Error('rede proibida nos testes'); };
  const define = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  const box = new Map();
  define('localStorage', { getItem: k => box.get(k) ?? null, setItem: (k, v) => void box.set(k, String(v)), removeItem: k => void box.delete(k), clear: () => box.clear() });
  define('window', new EventTarget());
  define('navigator', { onLine: false });
  registerHooks({
    resolve(spec, ctx, next) {
      if (spec.startsWith('.') && ctx.parentURL?.startsWith(SRC.href)) {
        const name = spec.split('/').pop();
        if (Object.hasOwn(stubs, name)) return { url: 'qa-stub:' + name, format: 'module', shortCircuit: true };
        return next(new URL(spec + '.ts', ctx.parentURL).href, ctx);
      }
      if (spec === 'dexie' && stubs.dexie) return { url: 'qa-stub:dexie', format: 'module', shortCircuit: true };
      return next(spec, ctx);
    },
    load(url, ctx, next) {
      if (!url.startsWith('qa-stub:')) return next(url, ctx);
      const name = url.slice(8);
      const source = `const s = globalThis.__qaStubs[${JSON.stringify(name)}];\n` + Object.keys(stubs[name]).map(k => (k === 'default' ? 'export default s.default;' : `export const ${k} = s.${k};`)).join('\n');
      return { format: 'module', source, shortCircuit: true };
    },
  });
}
