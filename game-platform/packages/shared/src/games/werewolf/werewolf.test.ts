import { describe, expect, it } from 'vitest';
import { seededRng } from '../../rng';
import { werewolf, defaultRoles, type Role, type State } from './index';

const T0 = 1_000_000;
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const ctx = (now = T0, seed = 1) => ({ now, rng: seededRng(seed) });

/** Game with fixed roles (seat order) for scripted tests. */
function fixed(roles: Role[], settings: Record<string, unknown> = {}): State {
  const s = werewolf.createInitialState({ playerIds: ids(roles.length), settings }, ctx());
  s.roles = Object.fromEntries(roles.map((r, i) => [`p${i}`, r]));
  return s;
}
// p0,p1 wolves, p2 seer, p3 guard, p4 witch, p5..p7 villagers
const STD: Role[] = ['WOLF', 'WOLF', 'SEER', 'GUARD', 'WITCH', 'VILLAGER', 'VILLAGER', 'VILLAGER'];

function act(s: State, pid: string, a: unknown, now = T0): State {
  const v = werewolf.validateAction(s, pid, a, ctx(now));
  if (!v.ok) throw new Error(`${pid} ${JSON.stringify(a)}: ${v.code}`);
  return werewolf.applyAction(s, pid, a, ctx(now));
}
const code = (s: State, pid: string, a: unknown) => {
  const v = werewolf.validateAction(s, pid, a, ctx());
  return v.ok ? 'OK' : v.code;
};
/** Run a whole night: wolves kill `kill`, seer/guard act, witch action (or none). */
function night(s: State, o: { kill?: string; seer?: string; guard?: string; witch?: { heal: boolean; killId?: string } }): State {
  for (const w of s.order.filter((id) => s.alive[id] && s.roles[id] === 'WOLF')) if (o.kill) s = act(s, w, { type: 'wolf_vote', targetId: o.kill });
  const seer = s.order.find((id) => s.alive[id] && s.roles[id] === 'SEER');
  if (seer && o.seer) s = act(s, seer, { type: 'seer_check', targetId: o.seer });
  const guard = s.order.find((id) => s.alive[id] && s.roles[id] === 'GUARD');
  if (guard && o.guard) s = act(s, guard, { type: 'guard', targetId: o.guard });
  if (s.phase === 'NIGHT' && s.nightStep === 'MAIN') s = werewolf.onTimeout!(s, ctx());
  if (s.phase === 'NIGHT' && s.nightStep === 'WITCH') {
    const witch = s.order.find((id) => s.alive[id] && s.roles[id] === 'WITCH')!;
    s = o.witch ? act(s, witch, { type: 'witch', ...o.witch }) : werewolf.onTimeout!(s, ctx());
  }
  return s;
}
const skipDay = (s: State) => werewolf.onTimeout!(s, ctx());
function voteAll(s: State, target: string | null): State {
  for (const id of s.order.filter((x) => s.alive[x])) s = act(s, id, { type: 'vote', targetId: target });
  return s;
}

describe('werewolf settings and roles', () => {
  it('deals default role counts for 6/12/20 players', () => {
    for (const [n, wolves] of [[6, 2], [12, 3], [20, 5]] as const) {
      const s = werewolf.createInitialState({ playerIds: ids(n), settings: {} }, ctx(T0, n));
      const count = (r: Role) => Object.values(s.roles).filter((x) => x === r).length;
      expect(count('WOLF')).toBe(wolves);
      expect([count('SEER'), count('GUARD'), count('WITCH')]).toEqual([1, 1, 1]);
      expect(count('VILLAGER')).toBe(n - wolves - 3);
      expect(s.phase).toBe('NIGHT');
      expect(s.phaseEndsAt).toBe(T0 + 45_000);
    }
    expect(defaultRoles(16).wolf).toBe(4);
  });

  it('validates settings', () => {
    expect(werewolf.parseSettings({})).toMatchObject({ nightSeconds: 45, daySeconds: 120, voteSeconds: 45 });
    expect(() => werewolf.parseSettings({ nightSeconds: 10 })).toThrow();
    expect(() => werewolf.parseSettings({ roles: { wolf: 0, seer: 1, guard: 1, witch: 1 } })).toThrow();
    expect(() => werewolf.parseSettings({ roles: { wolf: 2, seer: 2, guard: 1, witch: 1 } })).toThrow();
    expect(() => werewolf.parseSettings({ roles: { wolf: 3, seer: 1, guard: 1, witch: 1 } }, 6)).toThrow(); // 3 = half
    expect(werewolf.parseSettings({ roles: { wolf: 2, seer: 1, guard: 1, witch: 1 } }, 6)).toBeTruthy();
    expect(() => werewolf.createInitialState({ playerIds: ids(6), settings: { roles: { wolf: 3, seer: 1, guard: 1, witch: 1 } } }, ctx())).toThrow();
    const s = werewolf.createInitialState({ playerIds: ids(10), settings: { roles: { wolf: 2, seer: 0, guard: 1, witch: 0 } } }, ctx());
    expect(Object.values(s.roles).filter((r) => r === 'VILLAGER').length).toBe(7);
  });
});

describe('werewolf night and day', () => {
  it('runs a full scripted cycle with seer result and vote elimination', () => {
    let s = fixed(STD);
    s = act(s, 'p0', { type: 'wolf_vote', targetId: 'p5' });
    expect(werewolf.getPrivateState(s, 'p1')!.wolves!.votes).toEqual({ p0: 'p5' });
    s = act(s, 'p1', { type: 'wolf_vote', targetId: 'p5' });
    s = act(s, 'p2', { type: 'seer_check', targetId: 'p0' });
    expect(werewolf.getPrivateState(s, 'p2')!.seerResults).toEqual([{ day: 1, targetId: 'p0', team: 'WOLF' }]);
    s = act(s, 'p3', { type: 'guard', targetId: 'p3' });
    // early end of MAIN step -> witch step, witch sees victim
    expect(s.nightStep).toBe('WITCH');
    expect(werewolf.getPrivateState(s, 'p4')!.witch).toMatchObject({ victimId: 'p5', heal: true, kill: true, step: true });
    s = act(s, 'p4', { type: 'witch', heal: false });
    expect(s.phase).toBe('DAY');
    const pub = werewolf.getPublicState(s);
    expect(pub.lastDeaths).toEqual(['p5']);
    expect(pub.players.find((x) => x.id === 'p5')!.revealedRole).toBe('VILLAGER');
    expect(pub.players.find((x) => x.id === 'p0')!.revealedRole).toBeNull();
    // DAY ends early when all living skip
    for (const id of s.order.filter((x) => s.alive[x])) s = act(s, id, { type: 'skip_discussion' });
    expect(s.phase).toBe('VOTING');
    s = act(s, 'p2', { type: 'vote', targetId: 'p0' });
    expect(werewolf.getPublicState(s).voting).toEqual({ tally: { p0: 1 }, abstain: 0, voted: ['p2'] });
    expect(werewolf.getPublicState(s).lastVote).toBeNull();
    for (const id of ['p0', 'p1', 'p3', 'p4', 'p6', 'p7']) s = act(s, id, { type: 'vote', targetId: id === 'p0' ? null : 'p0' });
    expect(s.alive.p0).toBe(false);
    expect(werewolf.getPublicState(s).lastVote).toMatchObject({ eliminatedId: 'p0', votes: { p2: 'p0', p0: null } });
    expect(s.phase).toBe('NIGHT');
    expect(s.day).toBe(2);
  });

  it('guard saves the victim and cannot repeat', () => {
    let s = night(fixed(STD), { kill: 'p5', guard: 'p5' });
    expect(s.lastDeaths).toEqual([]);
    s = skipDay(skipDay(s)); // DAY -> VOTING -> (no votes) NIGHT
    expect(s.phase).toBe('NIGHT');
    expect(code(s, 'p3', { type: 'guard', targetId: 'p5' })).toBe('GUARD_REPEAT');
    expect(code(s, 'p3', { type: 'guard', targetId: 'p6' })).toBe('OK');
  });

  it('witch heals once and kills once', () => {
    let s = night(fixed(STD), { kill: 'p5', witch: { heal: true } });
    expect(s.lastDeaths).toEqual([]);
    s = skipDay(skipDay(s));
    s = night(s, { kill: 'p6', witch: { heal: false, killId: 'p0' } });
    expect(s.lastDeaths).toEqual(['p0', 'p6']);
    s = skipDay(skipDay(s));
    // both potions gone: no witch step any more
    s = night(s, { kill: 'p7' });
    expect(s.phase).not.toBe('NIGHT');
    expect(s.alive.p7).toBe(false);
  });

  it('rejects used potions', () => {
    let s = night(fixed(STD), { kill: 'p5', witch: { heal: true } });
    s = skipDay(skipDay(s));
    for (const w of ['p0', 'p1']) s = act(s, w, { type: 'wolf_vote', targetId: 'p6' });
    s = werewolf.onTimeout!(s, ctx());
    expect(s.nightStep).toBe('WITCH');
    expect(code(s, 'p4', { type: 'witch', heal: true })).toBe('POTION_USED');
    expect(code(s, 'p4', { type: 'witch', heal: false, killId: 'p4' })).toBe('BAD_TARGET');
  });

  it('wolf vote tie means no kill', () => {
    let s = fixed(STD);
    s = act(s, 'p0', { type: 'wolf_vote', targetId: 'p5' });
    s = act(s, 'p1', { type: 'wolf_vote', targetId: 'p6' });
    s = werewolf.onTimeout!(s, ctx());
    expect(werewolf.getPrivateState(s, 'p4')!.witch!.victimId).toBeNull();
    expect(code(s, 'p4', { type: 'witch', heal: true })).toBe('BAD_TARGET');
    s = werewolf.onTimeout!(s, ctx());
    expect(s.lastDeaths).toEqual([]);
  });

  it('day vote tie eliminates nobody', () => {
    let s = skipDay(night(fixed(STD), {}));
    expect(s.phase).toBe('VOTING');
    const alive = s.order.filter((x) => s.alive[x]);
    alive.forEach((id, i) => { s = act(s, id, { type: 'vote', targetId: i % 2 ? 'p5' : 'p6' }); });
    expect(s.lastVote!.eliminatedId).toBeNull();
    expect(s.order.every((id) => s.alive[id])).toBe(true);
  });

  it('rejects wrong role, phase, target, dead actors and double actions', () => {
    let s = fixed(STD);
    expect(code(s, 'p5', { type: 'wolf_vote', targetId: 'p6' })).toBe('NOT_YOUR_ROLE');
    expect(code(s, 'p0', { type: 'wolf_vote', targetId: 'p1' })).toBe('BAD_TARGET');
    expect(code(s, 'p2', { type: 'seer_check', targetId: 'p2' })).toBe('BAD_TARGET');
    expect(code(s, 'p0', { type: 'vote', targetId: null })).toBe('WRONG_PHASE');
    expect(code(s, 'p4', { type: 'witch', heal: false })).toBe('WRONG_PHASE');
    expect(code(s, 'p0', { type: 'dance' })).toBe('BAD_ACTION');
    expect(code(s, 'p0', 'x')).toBe('BAD_ACTION');
    expect(code(s, 'ghost', { type: 'skip_discussion' })).toBe('NOT_ALIVE');
    s = act(s, 'p0', { type: 'wolf_vote', targetId: 'p5' });
    expect(code(s, 'p0', { type: 'wolf_vote', targetId: 'p6' })).toBe('ALREADY_ACTED');
  });

  it('dead players cannot act', () => {
    let s = night(fixed(STD), { kill: 'p2' });
    expect(s.alive.p2).toBe(false);
    expect(code(s, 'p2', { type: 'skip_discussion' })).toBe('NOT_ALIVE');
    s = skipDay(s);
    expect(code(s, 'p2', { type: 'vote', targetId: null })).toBe('NOT_ALIVE');
    expect(code(s, 'p3', { type: 'vote', targetId: 'p2' })).toBe('BAD_TARGET');
  });

  it('timeouts follow the phase deadlines', () => {
    let s = fixed(STD, { nightSeconds: 30, daySeconds: 60, voteSeconds: 20 });
    expect(werewolf.nextDeadline!(s)).toBe(T0 + 30_000);
    s = werewolf.onTimeout!(s, ctx(T0 + 30_000)); // MAIN -> WITCH
    expect(s.nightStep).toBe('WITCH');
    expect(werewolf.nextDeadline!(s)).toBe(T0 + 60_000);
    s = werewolf.onTimeout!(s, ctx(T0 + 60_000)); // -> DAY
    expect(s.phase).toBe('DAY');
    expect(werewolf.nextDeadline!(s)).toBe(T0 + 120_000);
    s = werewolf.onTimeout!(s, ctx(T0 + 120_000));
    expect(s.phase).toBe('VOTING');
    expect(werewolf.nextDeadline!(s)).toBe(T0 + 140_000);
    s = werewolf.onTimeout!(s, ctx(T0 + 140_000));
    expect([s.phase, s.day, s.phaseEndsAt]).toEqual(['NIGHT', 2, T0 + 170_000]);
  });
});

describe('werewolf endings, leave, chat', () => {
  it('village wins when all wolves are dead', () => {
    let s = fixed(STD);
    s = night(s, { witch: { heal: false, killId: 'p0' } });
    s = skipDay(s);
    s = voteAll(s, 'p1');
    expect(s.phase).toBe('GAME_OVER');
    expect(werewolf.checkOutcome(s)).toMatchObject({ status: 'WIN', winnerIds: ['p2', 'p3', 'p4', 'p5', 'p6', 'p7'] });
    expect(werewolf.nextDeadline!(s)).toBeNull();
    expect(werewolf.getPublicState(s).players.every((x) => x.revealedRole)).toBe(true);
  });

  it('wolves win at parity', () => {
    let s = fixed(['WOLF', 'VILLAGER', 'VILLAGER', 'VILLAGER', 'VILLAGER', 'VILLAGER'], { roles: { wolf: 1, seer: 0, guard: 0, witch: 0 } });
    s = night(s, { kill: 'p1' }); // 1 wolf vs 4
    s = skipDay(s);
    s = voteAll(s, 'p2'); // 1 vs 3
    s = night(s, { kill: 'p3' }); // 1 vs 2
    s = skipDay(s);
    s = voteAll(s, 'p4'); // 1 vs 1 -> wolves
    expect(s.winner).toBe('WOLF');
    expect(werewolf.checkOutcome(s)!.winnerIds).toEqual(['p0']);
  });

  it('leaving kills the player, reveals the role and can end the game or the phase', () => {
    let s = fixed(STD);
    s = act(s, 'p0', { type: 'wolf_vote', targetId: 'p5' });
    s = act(s, 'p2', { type: 'seer_check', targetId: 'p5' });
    s = act(s, 'p3', { type: 'guard', targetId: 'p6' });
    s = werewolf.onPlayerLeave!(s, 'p1', ctx()); // last missing actor leaves -> step ends, p0 alone is majority
    expect(werewolf.getPublicState(s).players[1]).toEqual({ id: 'p1', alive: false, revealedRole: 'WOLF' });
    expect(s.nightStep).toBe('WITCH');
    expect(s.victimId).toBe('p5');
    s = werewolf.onPlayerLeave!(s, 'p0', ctx());
    expect(s.winner).toBe('VILLAGE');
    expect(werewolf.onPlayerLeave!(s, 'p2', ctx())).toBe(s);
  });

  it('chat channels', () => {
    let s = fixed(STD);
    expect(werewolf.chatChannels!(s, 'p0')).toEqual(['wolves']);
    expect(werewolf.chatChannels!(s, 'p5')).toEqual([]);
    expect(werewolf.chatChannels!(s, 'spectator')).toEqual(['dead']);
    s = night(s, { kill: 'p5' });
    expect(werewolf.chatChannels!(s, 'p0')).toEqual(['all', 'wolves']);
    expect(werewolf.chatChannels!(s, 'p6')).toEqual(['all']);
    expect(werewolf.chatChannels!(s, 'p5')).toEqual(['dead']);
    s = werewolf.onPlayerLeave!(werewolf.onPlayerLeave!(s, 'p0', ctx()), 'p1', ctx());
    expect(werewolf.chatChannels!(s, 'p6')).toEqual(['all']);
    expect(werewolf.chatChannels!(s, 'p5')).toEqual(['all', 'dead']);
  });
});

describe('werewolf secrecy', () => {
  /** What `viewer` can see. */
  const view = (s: State, viewer: string) => JSON.stringify([werewolf.getPublicState(s), werewolf.getPrivateState(s, viewer)]);
  /** Swapping the roles of two living players the viewer has no right to know must not change the viewer's view. */
  function assertNoLeak(s: State) {
    for (const viewer of s.order) {
      const knows = (x: string) => x === viewer || !s.alive[x]
        || (s.roles[viewer] === 'WOLF' && s.roles[x] === 'WOLF')
        || (s.roles[viewer] === 'SEER' && s.seerResults.some((r) => r.targetId === x));
      const hidden = s.order.filter((x) => !knows(x));
      for (const a of hidden) for (const b of hidden) {
        if (a >= b || s.roles[a] === s.roles[b]) continue;
        const t = structuredClone(s);
        [t.roles[a], t.roles[b]] = [t.roles[b]!, t.roles[a]!];
        expect(view(t, viewer), `${viewer} learns ${a}/${b}`).toBe(view(s, viewer));
      }
    }
  }

  it('never leaks living roles through public or private state', () => {
    let s = fixed(STD);
    assertNoLeak(s);
    s = act(s, 'p0', { type: 'wolf_vote', targetId: 'p5' });
    s = act(s, 'p2', { type: 'seer_check', targetId: 'p1' });
    assertNoLeak(s);
    s = act(s, 'p1', { type: 'wolf_vote', targetId: 'p5' });
    s = act(s, 'p3', { type: 'guard', targetId: 'p6' });
    assertNoLeak(s); // witch step
    s = act(s, 'p4', { type: 'witch', heal: false, killId: 'p7' });
    assertNoLeak(s); // day
    for (const p of werewolf.getPublicState(s).players) expect(p.revealedRole === null).toBe(s.alive[p.id]);
    s = skipDay(s);
    s = act(s, 'p0', { type: 'vote', targetId: 'p3' });
    assertNoLeak(s);
    expect(werewolf.getPrivateState(s, 'spectator')).toBeNull();
  });
});

describe('werewolf random play', () => {
  it.each([6, 12, 20])('always terminates with a winner (%i players)', (n) => {
    for (let seed = 1; seed <= 30; seed++) {
      const rng = seededRng(seed * 97 + n);
      let now = T0;
      let s = werewolf.createInitialState({ playerIds: ids(n), settings: {} }, { now, rng });
      const pick = <T,>(xs: T[]) => xs[rng.int(xs.length)]!;
      for (let steps = 0; s.phase !== 'GAME_OVER'; steps++) {
        expect(steps).toBeLessThan(5000);
        const alive = s.order.filter((id) => s.alive[id]);
        const r = rng.int(20);
        if (r === 0) { now = werewolf.nextDeadline!(s)!; s = werewolf.onTimeout!(s, { now, rng }); continue; }
        if (r === 1 && n > 6) { s = werewolf.onPlayerLeave!(s, pick(alive), { now, rng }); continue; }
        const pid = pick(alive);
        const action = pick<unknown>([
          { type: 'wolf_vote', targetId: pick(alive) }, { type: 'seer_check', targetId: pick(alive) },
          { type: 'guard', targetId: pick(alive) }, { type: 'witch', heal: rng.int(2) === 0, killId: rng.int(3) ? undefined : pick(alive) },
          { type: 'vote', targetId: rng.int(4) ? pick(alive) : null }, { type: 'skip_discussion' },
        ]);
        if (werewolf.validateAction(s, pid, action, { now, rng }).ok) s = werewolf.applyAction(s, pid, action, { now, rng });
      }
      expect(werewolf.checkOutcome(s)!.winnerIds.length).toBeGreaterThan(0);
    }
  });
});
