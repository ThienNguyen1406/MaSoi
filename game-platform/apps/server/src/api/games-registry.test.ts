/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import { getEngine } from '@gp/shared';

// Read by Vite at test time: the server tsconfig has Workers types, not Node's fs.
const migrations = import.meta.glob<string>('../../migrations/*.sql', { query: '?raw', import: 'default', eager: true });

// A game row without an engine shows in the lobby but every "Tạo phòng" fails with GAME_NOT_FOUND.
describe('games registry', () => {
  it('every game inserted by a migration has an engine', () => {
    const codes = Object.values(migrations).flatMap((sql) =>
      (sql.match(/INSERT INTO games[^;]*;/g) ?? []).flatMap((s) => [...s.matchAll(/^\s*\('([a-z0-9-]+)'/gm)].map((m) => m[1]!)),
    );
    expect(codes.length).toBeGreaterThan(40);
    expect(codes.filter((c) => !getEngine(c))).toEqual([]);
  });
});
