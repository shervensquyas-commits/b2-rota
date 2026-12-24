// Regras puras da atualização: sem imports, usadas pelo app, pelo build (vite.config.ts) e pelos testes.

/** Versão do banco local (Dexie) que este código usa. Tem de ser igual ao maior this.version(n) de db.ts. */
export const DB_SCHEMA = 1;

/** nova = pode instalar; mesma = nada a fazer; recusada = mais antiga, com banco local antigo ou impossível de comparar. */
export type Verdict = 'nova' | 'mesma' | 'recusada';

// AAAAMMDD.HHMM em UTC, com o commit opcional
const stampOf = (b: unknown) => (typeof b === 'string' && /^(\d{8}\.\d{4})(-[0-9a-z]+)?$/i.exec(b)?.[1]) || '';

/**
 * Compara a versão instalada com o /version.json do servidor.
 * A data sozinha não chega: código antigo compilado hoje tem data nova. Por isso exige também `db`, que os
 * pacotes anteriores a esta regra não publicam.
 */
export function judgeBuild(current: string, server: unknown): Verdict {
  const v = server as { build?: unknown; db?: unknown } | null | undefined;
  if (v?.build && v.build === current) return 'mesma';
  const mine = stampOf(current), theirs = stampOf(v?.build);
  if (!mine || !theirs || theirs <= mine) return 'recusada';
  return Number.isInteger(v?.db) && (v!.db as number) >= DB_SCHEMA ? 'nova' : 'recusada';
}

