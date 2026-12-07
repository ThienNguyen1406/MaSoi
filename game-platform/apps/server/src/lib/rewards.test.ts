import { beforeEach, describe, expect, it } from 'vitest';
import { testDb } from './test-db';
import { claimReward, rewardsView } from './rewards';
import { walletView } from './wallet';

const NOW = Date.parse('2026-12-07T03:00:00Z');
let sql: ReturnType<typeof testDb>['sql'];
let db: D1Database;
let n = 0;
beforeEach(() => {
  ({ sql, db } = testDb(
    "CREATE TABLE users (id TEXT PRIMARY KEY); INSERT INTO users VALUES ('u1'), ('u2');" +
    'CREATE TABLE matches (id TEXT, game_code TEXT, status TEXT, finished_at INTEGER); CREATE TABLE match_players (match_id TEXT, user_id TEXT, outcome TEXT)',
    '0010_wallet.sql',
  ));
});

function match(outcome: string, at = NOW, opponent = true) {
  const id = `m${n++}`;
  sql.prepare("INSERT INTO matches VALUES (?, 'caro', 'FINISHED', ?)").run(id, at);
  sql.prepare("INSERT INTO match_players VALUES (?, 'u1', ?)").run(id, outcome);
  if (opponent) sql.prepare("INSERT INTO match_players VALUES (?, 'u2', 'LOSS')").run(id);
}

describe('rewards', () => {
  it('ignores solo matches and refuses unfinished goals', async () => {
    match('WIN', NOW, false);
    await expect(claimReward(db, 'u1', 'first_win', NOW)).rejects.toMatchObject({ code: 'NOT_COMPLETED' });
    await expect(claimReward(db, 'u1', 'nope', NOW)).rejects.toMatchObject({ code: 'REWARD_NOT_FOUND' });
  });

  it('pays an achievement once and a mission once per day', async () => {
    match('WIN');
    const twice = await Promise.all([claimReward(db, 'u1', 'first_win', NOW), claimReward(db, 'u1', 'first_win', NOW)]);
    expect(twice.sort()).toEqual([0, 100]);
    expect(await claimReward(db, 'u1', 'daily_play1', NOW)).toBe(50);
    expect(await claimReward(db, 'u1', 'daily_play1', NOW)).toBe(0);
    const tomorrow = NOW + 86_400_000;
    await expect(claimReward(db, 'u1', 'daily_play1', tomorrow)).rejects.toMatchObject({ code: 'NOT_COMPLETED' });
    match('LOSS', tomorrow);
    expect(await claimReward(db, 'u1', 'daily_play1', tomorrow)).toBe(50);
    expect((await walletView(db, 'u1', tomorrow)).balance).toBe(200);
  });

  it('counts the best win streak', async () => {
    ['WIN', 'WIN', 'LOSS', 'WIN', 'WIN', 'WIN', 'LOSS'].forEach((o, i) => match(o, NOW + i));
    const v = await rewardsView(db, 'u1', NOW);
    expect(v.achievements.find((a) => a.code === 'winstreak3')).toMatchObject({ progress: 3, claimed: false });
  });
});
