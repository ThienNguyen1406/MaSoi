import { z } from 'zod';
import type { EngineCtx, GameEngine, GameOutcome, StartInput, ValidationResult } from '../../engine';

/**
 * Cờ cá ngựa, written from scratch for Game Hub (Vietnamese house rules):
 * - 48-cell ring, 12 cells per colour; each colour enters the ring at seat * 12.
 * - A horse leaves the stable on a 1 or a 6. Rolling a 6 gives another roll.
 * - Landing on an opponent's horse kicks it back to its stable; you may not land on your own horse.
 * - After a full lap a horse climbs the 6-step home column with exact rolls; step 6 is the goal.
 * - First player with all 4 horses on the goal wins.
 * Horse progress: -1 stable, 0..47 ring (relative to own entry), 48..53 home steps 1..6.
 */
export const RING = 48;
export const HORSES = 4;
export const STABLE = -1;
export const GOAL = RING + 5; // home step 6
export const TURN_MS = 30_000;
export const COLORS = ['red', 'blue', 'green', 'yellow'] as const;
export type Color = (typeof COLORS)[number];

export interface Seat {
  id: string;
  color: Color;
  horses: number[];
  left: boolean;
}

export interface LastMove {
  playerId: string;
  dice: number;
  horse?: number;
  from?: number;
  to?: number;
  kicked?: { playerId: string; horse: number }[];
  passed?: boolean;
}

export interface CaNguaState {
  seats: Seat[];
  turn: number; // index into seats
  phase: 'roll' | 'move';
  dice: number | null;
  legal: number[]; // horse indexes the current player may move
  last: LastMove | null;
  winner: string | null;
  reason: string | null;
  deadline: number | null;
}

export type CaNguaPublic = Omit<CaNguaState, 'turn' | 'deadline' | 'reason'> & { turnId: string | null };

const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('roll') }),
  z.object({ type: z.literal('move'), horse: z.number().int().min(0).max(HORSES - 1) }),
]);

/** Ring cell (0..47) of a horse on the ring, or null when in the stable or the home column. */
export function cellOf(seatIndex: number, progress: number): number | null {
  return progress >= 0 && progress < RING ? (seatIndex * 12 + progress) % RING : null;
}

/** Where a horse would end up with `dice`, or null if it cannot move. Ignores other horses. */
export function target(progress: number, dice: number): number | null {
  if (progress === STABLE) return dice === 1 || dice === 6 ? 0 : null;
  const to = progress + dice;
  return to > GOAL ? null : to;
}

export function legalMoves(seats: Seat[], seatIndex: number, dice: number): number[] {
  const me = seats[seatIndex]!;
  return me.horses.flatMap((p, i) => {
    if (p === GOAL) return [];
    const to = target(p, dice);
    // Own horses block the landing square (ring cell or home step); the goal holds all four.
    if (to === null || (to !== GOAL && me.horses.some((q, j) => j !== i && q === to))) return [];
    return [i];
  });
}

function nextSeat(seats: Seat[], from: number): number {
  for (let step = 1; step <= seats.length; step++) {
    const i = (from + step) % seats.length;
    if (!seats[i]!.left) return i;
  }
  return from;
}

function passTurn(state: CaNguaState, seats: Seat[], now: number, sameSeat: boolean): CaNguaState {
  return {
    ...state,
    seats,
    turn: sameSeat ? state.turn : nextSeat(seats, state.turn),
    phase: 'roll',
    dice: null,
    legal: [],
    deadline: now + TURN_MS,
  };
}

export const flightchess: GameEngine<CaNguaState, CaNguaPublic, null> = {
  meta: { code: 'flightchess', name: 'Cờ cá ngựa', minPlayers: 2, maxPlayers: 4, rulesVersion: 'vn-1' },

  parseSettings() {
    return {};
  },

  createInitialState(input: StartInput, ctx: EngineCtx): CaNguaState {
    return {
      seats: input.playerIds.map((id, i) => ({ id, color: COLORS[i]!, horses: Array(HORSES).fill(STABLE), left: false })),
      turn: 0,
      phase: 'roll',
      dice: null,
      legal: [],
      last: null,
      winner: null,
      reason: null,
      deadline: ctx.now + TURN_MS,
    };
  },

  validateAction(state, playerId, action): ValidationResult {
    const parsed = actionSchema.safeParse(action);
    if (!parsed.success) return { ok: false, code: 'BAD_ACTION', message: 'Thao tác không hợp lệ' };
    if (state.winner) return { ok: false, code: 'GAME_OVER', message: 'Ván đã kết thúc' };
    if (state.seats[state.turn]?.id !== playerId) return { ok: false, code: 'NOT_YOUR_TURN', message: 'Chưa đến lượt bạn' };
    if (parsed.data.type === 'roll') {
      return state.phase === 'roll' ? { ok: true } : { ok: false, code: 'ALREADY_ROLLED', message: 'Bạn đã đổ xúc xắc, hãy chọn ngựa' };
    }
    if (state.phase !== 'move') return { ok: false, code: 'NEED_ROLL', message: 'Hãy đổ xúc xắc trước' };
    if (!state.legal.includes(parsed.data.horse)) return { ok: false, code: 'ILLEGAL_MOVE', message: 'Con ngựa này không đi được' };
    return { ok: true };
  },

  applyAction(state, playerId, action, ctx) {
    const act = actionSchema.parse(action);
    if (act.type === 'roll') {
      const dice = ctx.rng.int(6) + 1;
      const legal = legalMoves(state.seats, state.turn, dice);
      if (legal.length === 0) {
        // No move: a 6 still earns another roll.
        return { ...passTurn(state, state.seats, ctx.now, dice === 6), last: { playerId, dice, passed: true } };
      }
      return { ...state, phase: 'move', dice, legal, deadline: ctx.now + TURN_MS };
    }

    const dice = state.dice!;
    const from = state.seats[state.turn]!.horses[act.horse]!;
    const to = target(from, dice)!;
    const landing = cellOf(state.turn, to);
    const kicked: { playerId: string; horse: number }[] = [];
    const seats = state.seats.map((seat, si) => {
      if (si === state.turn) return { ...seat, horses: seat.horses.map((p, i) => (i === act.horse ? to : p)) };
      if (landing === null || seat.left) return seat;
      const horses = seat.horses.map((p, i) => {
        if (cellOf(si, p) !== landing) return p;
        kicked.push({ playerId: seat.id, horse: i });
        return STABLE;
      });
      return { ...seat, horses };
    });
    const last: LastMove = { playerId, dice, horse: act.horse, from, to, kicked };

    if (seats[state.turn]!.horses.every((p) => p === GOAL)) {
      return { ...state, seats, phase: 'roll', dice: null, legal: [], last, winner: playerId, reason: 'all_home', deadline: null };
    }
    return { ...passTurn(state, seats, ctx.now, dice === 6), last };
  },

  getPublicState(state) {
    const { turn, deadline: _d, reason: _r, ...rest } = state;
    return { ...rest, turnId: state.winner ? null : (state.seats[turn]?.id ?? null) };
  },

  getPrivateState() {
    return null;
  },

  checkOutcome(state): GameOutcome | null {
    if (!state.winner) return null;
    const scores = Object.fromEntries(state.seats.map((s) => [s.id, s.horses.filter((p) => p === GOAL).length]));
    return { status: 'WIN', winnerIds: [state.winner], scores, reason: state.reason ?? 'all_home' };
  },

  nextDeadline(state) {
    return state.winner ? null : state.deadline;
  },

  /** Out of time: roll for the player, or move the horse that is furthest along. */
  onTimeout(state, ctx) {
    if (state.winner) return state;
    const id = state.seats[state.turn]!.id;
    if (state.phase === 'roll') return this.applyAction(state, id, { type: 'roll' }, ctx);
    const horses = state.seats[state.turn]!.horses;
    const horse = [...state.legal].sort((a, b) => horses[b]! - horses[a]!)[0]!;
    return this.applyAction(state, id, { type: 'move', horse }, ctx);
  },

  onPlayerLeave(state, playerId, ctx) {
    if (state.winner) return state;
    const seats = state.seats.map((s) => (s.id === playerId ? { ...s, left: true } : s));
    const alive = seats.filter((s) => !s.left);
    if (alive.length <= 1) {
      return { ...state, seats, winner: alive[0]?.id ?? null, reason: 'opponent_left', phase: 'roll', dice: null, legal: [], deadline: null };
    }
    return state.seats[state.turn]!.id === playerId ? passTurn(state, seats, ctx.now, false) : { ...state, seats };
  },
};
