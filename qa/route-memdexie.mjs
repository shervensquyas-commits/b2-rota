// Imitação mínima de Dexie em memória, só para correr o src/lib/db.ts real em Node. NÃO é IndexedDB:
// prova as regras e o tudo-ou-nada pedidos à transação, não o comportamento do navegador.
// Transações "rw" correm uma de cada vez sobre uma cópia; só um fim sem erro a torna visível.
import { AsyncLocalStorage } from 'node:async_hooks';

const scope = new AsyncLocalStorage();
export const inTransaction = () => !!scope.getStore();
export const data = {};              // tabela → Map já confirmado
export const hooks = { put: null };  // (tabela, linha) antes de cada put; pode lançar
const KEYS = { recs: 'id', outbox: 'id', meta: 'key', blobs: 'id' };
let queue = Promise.resolve();

class MemTable {
  constructor(name) { this.name = name; data[name] = new Map(); }
  rows() {
    const tx = scope.getStore(); if (!tx) return data[this.name];
    if (!tx[this.name]) throw new Error('tabela fora da transação: ' + this.name);
    return tx[this.name];
  }
  async get(k) { return structuredClone(this.rows().get(k)); }
  async bulkGet(ks) { return Promise.all(ks.map(k => this.get(k))); }
  async toArray() { return structuredClone([...this.rows().values()]); }
  async put(row) { hooks.put?.(this.name, row); this.rows().set(row[KEYS[this.name]], structuredClone(row)); }
  async delete(k) { this.rows().delete(k); }
  where(index) {
    const parts = index.replace(/[[\]]/g, '').split('+');
    return { equals: v => ({ toArray: async () => (await this.toArray()).filter(r => parts.every((p, i) => r[p] === [].concat(v)[i])) }) };
  }
}

export default class MemDexie {
  version() { return { stores: defs => { for (const n of Object.keys(defs)) this[n] = new MemTable(n); } }; }
  transaction(_mode, ...args) {
    const fn = args.pop(), tables = args.flat();
    if (scope.getStore()) return fn();
    const job = queue.then(async () => {
      const draft = Object.fromEntries(tables.map(t => [t.name, new Map(data[t.name])]));
      const out = await scope.run(draft, fn);
      for (const n of Object.keys(draft)) data[n] = draft[n];
      return out;
    });
    queue = job.catch(() => {});
    return job;
  }
}
