/// <reference types="node" />
// Test helper: real SQL on node:sqlite behind the few D1 methods the code under test uses.
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

export function testDb(schema: string, ...migrations: string[]) {
  const sql = new DatabaseSync(':memory:');
  sql.exec(schema);
  for (const m of migrations) sql.exec(readFileSync(`apps/server/migrations/${m}`, 'utf8'));
  const db = {
    prepare: (q: string) => ({
      bind: (...args: (string | number)[]) => ({
        first: async () => sql.prepare(q).get(...args) ?? null,
        all: async () => ({ results: sql.prepare(q).all(...args) }),
        run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...args).changes) } }),
      }),
    }),
  } as unknown as D1Database;
  return { sql, db };
}
