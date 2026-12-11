/// <reference types="node" />
// Test helper: real SQL on node:sqlite behind the D1 methods the code under test uses (including atomic batch).
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

interface BoundStmt {
  first: <T = unknown>() => Promise<T | null>;
  all: <T = unknown>() => Promise<{ results: T[] }>;
  run: () => Promise<{ meta: { changes: number } }>;
  _batchRun: () => { results: unknown[]; meta: { changes: number } };
}

export function testDb(schema: string, ...migrations: string[]) {
  const sql = new DatabaseSync(':memory:');
  sql.exec(schema);
  for (const m of migrations) sql.exec(readFileSync(`apps/server/migrations/${m}`, 'utf8'));

  const makeBound = (q: string, args: (string | number | null | Uint8Array)[]): BoundStmt => ({
    first: async <T = unknown>() => ((sql.prepare(q).get(...args) as T | undefined) ?? null),
    all: async <T = unknown>() => ({ results: sql.prepare(q).all(...args) as T[] }),
    run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...args).changes) } }),
    _batchRun: () => {
      const stmt = sql.prepare(q);
      if (/^\s*(SELECT|WITH)\b/i.test(q) || /\bRETURNING\b/i.test(q)) {
        return { results: stmt.all(...args), meta: { changes: 0 } };
      }
      const r = stmt.run(...args);
      return { results: [], meta: { changes: Number(r.changes) } };
    },
  });

  const db = {
    prepare: (q: string) => ({
      ...makeBound(q, []),
      bind: (...args: (string | number | null | Uint8Array)[]) => makeBound(q, args),
    }),
    batch: async (stmts: BoundStmt[]) => {
      sql.exec('BEGIN');
      try {
        const out = stmts.map((s) => s._batchRun());
        sql.exec('COMMIT');
        return out;
      } catch (e) {
        sql.exec('ROLLBACK');
        throw e;
      }
    },
  } as unknown as D1Database;
  return { sql, db };
}
