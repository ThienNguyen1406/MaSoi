/**
 * Ô ăn quan, rules v1.0.0 (traditional Vietnamese rules, written from scratch).
 *
 * Board: 12 positions in a ring. 0 = left quan, 1..5 = seat 0's dân squares, 6 = right quan, 7..11 = seat 1's dân squares.
 * Index +1 is "right" for BOTH players when each sees their own row at the bottom (seat 1's view is the board turned 180°).
 * Start: 5 dân per dân square; each quan square holds 1 quan stone (worth `quanValue` dân, default 10) and 0 dân.
 *
 * A turn: pick one of your own non-empty dân squares and a direction, scoop everything, drop one dân per position
 * (quan squares included). After the last drop, look at the next position:
 * - dân square with stones -> scoop it and keep sowing;
 * - quan square with stones (dân or quan stone) -> turn ends (you never scoop a quan);
 * - empty (an emptied quan counts as empty) -> if the position after it has stones, capture them; then repeat
 *   "empty then full" for chained captures; two empties in a row ends the turn.
 * - Quan non: a quan square still holding its quan stone with fewer than 5 dân cannot be captured unless
 *   `allowQuanNon` (default false); trying ends the turn with nothing captured.
 * Rải: at the start of your turn, if all 5 of your squares are empty, one dân from your captured pile goes into each.
 *   If you have fewer than 5, you borrow the shortfall from the opponent's captured dân and repay it at the end.
 *   If both piles together cannot cover 5, the game ends.
 * End: when both quan squares are empty (quan stones captured, no dân left in them). Each side's remaining dân go to
 *   that side's owner, debts are repaid, score = dân + quan stones * quanValue. Higher wins, equal = draw.
 * Turn clock `turnSeconds` (0 = off, else 10..120, default 30): on timeout the server plays a random legal move.
 * A player leaving mid-match forfeits.
 */
import { z } from 'zod';
import type { EngineCtx, GameEngine, GameOutcome } from '../../engine';

export const QUAN_POS = [0, 6] as const;
export const isQuan = (i: number) => i === 0 || i === 6;
/** Seat owning dân square i, or -1 for quan squares. */
export const ownerOf = (i: number): number => (i >= 1 && i <= 5 ? 0 : i >= 7 && i <= 11 ? 1 : -1);
const step = (i: number, d: 1 | -1) => (i + d + 12) % 12;

export type Dir = 'left' | 'right';

export type SowStep =
  | { t: 'pick'; at: number; n: number }
  | { t: 'drop'; at: number }
  | { t: 'capture'; at: number; dan: number; quan: boolean; seat: number }
  | { t: 'rai'; seat: number; borrowed: number };

export interface Pile {
  dan: number;
  quan: number;
}

export interface OanQuanState {
  /** Dân count at each of the 12 positions. */
  dan: number[];
  /** quanStone[0] = position 0 still holds its quan stone, quanStone[1] = position 6. */
  quanStone: [boolean, boolean];
  players: [string, string];
  captured: [Pile, Pile];
  /** Dân each seat borrowed from the other for rải, repaid at the end. */
  debt: [number, number];
  turn: string | null;
  lastMove: {
    seat: number;
    pit: number;
    dir: Dir;
    /** Board before the move, so the view can replay `steps`. */
    before: { dan: number[]; quanStone: [boolean, boolean] };
    steps: SowStep[];
  } | null;
  finished: GameOutcome | null;
  quanValue: number;
  allowQuanNon: boolean;
  turnSeconds: number;
  deadline: number | null;
}

export type OanQuanPublicState = OanQuanState;

const settingsSchema = z.object({
  quanValue: z.number().int().min(5).max(20).default(10),
  allowQuanNon: z.boolean().default(false),
  turnSeconds: z.union([z.literal(0), z.number().int().min(10).max(120)]).default(30),
});

const actionSchema = z.object({
  type: z.literal('sow'),
  pit: z.number().int(),
  dir: z.enum(['left', 'right']),
});

const seatOf = (s: OanQuanState, id: string) => s.players.indexOf(id);
const hasStones = (s: OanQuanState, i: number) => s.dan[i]! > 0 || (isQuan(i) && s.quanStone[i === 0 ? 0 : 1]);
export const score = (s: OanQuanState, seat: number) => s.captured[seat]!.dan + s.captured[seat]!.quan * s.quanValue;

function clone(s: OanQuanState): OanQuanState {
  return {
    ...s,
    dan: s.dan.slice(),
    quanStone: [...s.quanStone],
    captured: [{ ...s.captured[0] }, { ...s.captured[1] }],
    debt: [...s.debt],
  };
}

/** Sow in place on `s` (a clone). Returns the steps. */
function sow(s: OanQuanState, seat: number, pit: number, d: 1 | -1): SowStep[] {
  const steps: SowStep[] = [];
  let pos = pit;
  let hand = s.dan[pos]!;
  s.dan[pos] = 0;
  steps.push({ t: 'pick', at: pos, n: hand });
  // shortcut: relay sowing could in theory cycle forever; cap the number of scoops (never hit in real play).
  for (let guard = 0; guard < 500; guard++) {
    while (hand > 0) {
      pos = step(pos, d);
      s.dan[pos]!++;
      hand--;
      steps.push({ t: 'drop', at: pos });
    }
    const next = step(pos, d);
    if (hasStones(s, next)) {
      if (isQuan(next)) return steps;
      hand = s.dan[next]!;
      s.dan[next] = 0;
      pos = next;
      steps.push({ t: 'pick', at: pos, n: hand });
      continue;
    }
    // next is empty: capture chain "empty, full, empty, full..."
    let empty = next;
    for (;;) {
      const target = step(empty, d);
      if (!hasStones(s, target)) return steps;
      const qi = target === 0 ? 0 : 1;
      const quan = isQuan(target) && s.quanStone[qi];
      if (quan && s.dan[target]! < 5 && !s.allowQuanNon) return steps;
      const dan = s.dan[target]!;
      s.dan[target] = 0;
      if (quan) s.quanStone[qi] = false;
      s.captured[seat]!.dan += dan;
      s.captured[seat]!.quan += quan ? 1 : 0;
      steps.push({ t: 'capture', at: target, dan, quan, seat });
      empty = step(target, d);
      if (hasStones(s, empty)) return steps;
    }
  }
  return steps;
}

function finish(s: OanQuanState, outcome: GameOutcome): OanQuanState {
  return { ...s, turn: null, deadline: null, finished: outcome };
}

/** Sweep each side's dân to its owner, repay debts, score. Mutates the clone `s`. */
function endGame(s: OanQuanState, reason: string): OanQuanState {
  for (let i = 0; i < 12; i++) {
    const o = ownerOf(i);
    if (o >= 0) { s.captured[o]!.dan += s.dan[i]!; s.dan[i] = 0; }
  }
  for (const seat of [0, 1]) {
    const d = s.debt[seat]!;
    s.captured[seat]!.dan -= d;
    s.captured[1 - seat]!.dan += d;
    s.debt[seat] = 0;
  }
  const a = score(s, 0), b = score(s, 1);
  const scores = { [s.players[0]]: a, [s.players[1]]: b };
  if (a === b) return finish(s, { status: 'DRAW', winnerIds: [], scores, reason });
  return finish(s, { status: 'WIN', winnerIds: [s.players[a > b ? 0 : 1]], scores, reason });
}

/** Turn over: game end check, then hand the turn to `seat` (rải if their row is empty). Mutates the clone `s`. */
function passTurn(s: OanQuanState, seat: number, steps: SowStep[], ctx: EngineCtx): OanQuanState {
  if (!hasStones(s, 0) && !hasStones(s, 6)) return endGame(s, 'quan_gone');
  const base = seat === 0 ? 1 : 7;
  if ([0, 1, 2, 3, 4].every((k) => s.dan[base + k] === 0)) {
    const own = s.captured[seat]!, opp = s.captured[1 - seat]!;
    const borrowed = Math.max(0, 5 - own.dan);
    if (borrowed > opp.dan) return endGame(s, 'no_stones');
    own.dan -= 5 - borrowed;
    opp.dan -= borrowed;
    s.debt[seat]! += borrowed;
    for (let k = 0; k < 5; k++) s.dan[base + k] = 1;
    steps.push({ t: 'rai', seat, borrowed });
  }
  return { ...s, turn: s.players[seat]!, deadline: s.turnSeconds ? ctx.now + s.turnSeconds * 1000 : null };
}

function play(state: OanQuanState, seat: number, pit: number, dir: Dir, ctx: EngineCtx): OanQuanState {
  const s = clone(state);
  const steps = sow(s, seat, pit, dir === 'right' ? 1 : -1);
  s.lastMove = { seat, pit, dir, before: { dan: state.dan.slice(), quanStone: [...state.quanStone] }, steps };
  return passTurn(s, 1 - seat, steps, ctx);
}

export const oanquan: GameEngine<OanQuanState, OanQuanPublicState, null> = {
  meta: { code: 'oanquan', name: 'Ô ăn quan', minPlayers: 2, maxPlayers: 2, rulesVersion: '1.0.0' },

  parseSettings(raw) {
    return settingsSchema.parse(raw ?? {});
  },

  createInitialState({ playerIds, settings }, ctx) {
    if (playerIds.length !== 2) throw new Error('oanquan: cần đúng 2 người chơi');
    const { quanValue, allowQuanNon, turnSeconds } = settingsSchema.parse(settings);
    return {
      dan: Array.from({ length: 12 }, (_, i) => (isQuan(i) ? 0 : 5)),
      quanStone: [true, true],
      players: [playerIds[0]!, playerIds[1]!],
      captured: [{ dan: 0, quan: 0 }, { dan: 0, quan: 0 }],
      debt: [0, 0],
      turn: playerIds[0]!,
      lastMove: null,
      finished: null,
      quanValue,
      allowQuanNon,
      turnSeconds,
      deadline: turnSeconds ? ctx.now + turnSeconds * 1000 : null,
    };
  },

  validateAction(state, playerId, action) {
    const parsed = actionSchema.safeParse(action);
    if (!parsed.success) return { ok: false, code: 'BAD_ACTION', message: 'Hành động không hợp lệ' };
    const seat = seatOf(state, playerId);
    if (seat < 0) return { ok: false, code: 'NOT_A_PLAYER', message: 'Bạn không phải người chơi trong ván này' };
    if (state.finished) return { ok: false, code: 'GAME_OVER', message: 'Ván đã kết thúc' };
    if (state.turn !== playerId) return { ok: false, code: 'NOT_YOUR_TURN', message: 'Chưa đến lượt bạn' };
    const { pit } = parsed.data;
    if (ownerOf(pit) !== seat) return { ok: false, code: 'NOT_YOUR_SQUARE', message: 'Chỉ được bốc ô dân bên phía bạn' };
    if (state.dan[pit] === 0) return { ok: false, code: 'EMPTY_SQUARE', message: 'Ô này không có sỏi' };
    return { ok: true };
  },

  applyAction(state, playerId, action, ctx) {
    const a = actionSchema.parse(action);
    return play(state, seatOf(state, playerId), a.pit, a.dir, ctx);
  },

  getPublicState: (state) => state,
  getPrivateState: () => null,
  checkOutcome: (state) => state.finished,
  nextDeadline: (state) => state.deadline,

  onTimeout(state, ctx) {
    if (state.finished || state.deadline === null || ctx.now < state.deadline || !state.turn) return state;
    const seat = seatOf(state, state.turn);
    const base = seat === 0 ? 1 : 7;
    const pits = [0, 1, 2, 3, 4].map((k) => base + k).filter((i) => state.dan[i]! > 0);
    if (!pits.length) return state; // unreachable: rải guarantees stones at turn start
    const pit = pits[ctx.rng.int(pits.length)]!;
    return play(state, seat, pit, ctx.rng.int(2) ? 'right' : 'left', ctx);
  },

  onPlayerLeave(state, playerId) {
    const seat = seatOf(state, playerId);
    if (state.finished || seat < 0) return state;
    return finish(state, { status: 'WIN', winnerIds: [state.players[1 - seat]!], reason: 'left' });
  },
};
