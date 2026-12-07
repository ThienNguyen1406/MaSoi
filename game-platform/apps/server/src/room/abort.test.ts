/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import { testDb } from '../lib/test-db';
import { abortMatch } from './d1';

const schema = `CREATE TABLE matches (id TEXT PRIMARY KEY, status TEXT NOT NULL, finished_at INTEGER, result_json TEXT);`;

describe('abortMatch', () => {
  it('marks a playing match ABORTED and never touches a finished one', async () => {
    const { sql, db } = testDb(schema);
    sql.exec(`INSERT INTO matches VALUES ('m1', 'PLAYING', NULL, NULL), ('m2', 'FINISHED', 5, '{"status":"WIN"}')`);
    await abortMatch(db, 'm1', 100);
    await abortMatch(db, 'm2', 100);
    expect(sql.prepare('SELECT * FROM matches ORDER BY id').all()).toEqual([
      { id: 'm1', status: 'ABORTED', finished_at: 100, result_json: '{"reason":"admin_stop"}' },
      { id: 'm2', status: 'FINISHED', finished_at: 5, result_json: '{"status":"WIN"}' },
    ]);
  });
});
