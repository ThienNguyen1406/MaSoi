/**
 * Domino (double six, rút bài), rules v1.0.0:
 * - 28 tiles, 2–4 players, 7 each; the rest is the boneyard.
 * - The highest double leads (else the heaviest tile) and must play that tile.
 * - Match an open end. With no playable tile you draw until you can play; with the boneyard empty you pass.
 * - First empty hand wins. If everyone passes in a row the game is blocked: fewest pips wins (ties draw).
 */
import { z } from 'zod';
import type { GameEngine, GameOutcome, ValidationResult } from '../../engine';
import { shuffle } from '../../rng';

export type End = 'left' | 'right';
export const TILES: (readonly [number, number])[] = Array.from({ length: 7 }, (_, a) => Array.from({ length: 7 - a }, (_, k) => [a, a + k] as const)).flat();

export interface DominoState {
  players: string[];
  left: string[];
  hands: Record<string, number[]>;
  boneyard: number[];
  /** Left to right, each tile already turned so neighbours match. */
  line: { tile: number; a: number; b: number }[];
  opener: number | null;
  turn: string | null;
  passes: number;
  turnSeconds: number;
  deadline: number | null;
  outcome: GameOutcome | null;
}

export interface DominoPublicState {
  players: { id: string; count: number; left: boolean; hand: number[] | null }[];
  line: DominoState['line'];
  boneyard: number;
  opener: number | null;
  turn: string | null;
  deadline: number | null;
  finished: boolean;
}

export interface DominoPrivateState { hand: number[] }

const settingsSchema = z.object({ turnSeconds: z.union([z.literal(0), z.number().int().min(10).max(120)]).default(30) });
const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('play'), tile: z.number().int().min(0).max(27), end: z.enum(['left', 'right']) }),
  z.object({ type: z.literal('draw') }),
  z.object({ type: z.literal('pass') }),
]);
type Action = z.infer<typeof actionSchema>;

export const pips = (hand: readonly number[]) => hand.reduce((n, t) => n + TILES[t]![0] + TILES[t]![1], 0);

export function fits(line: DominoState['line'], tile: number, end: End): boolean {
  if (!line.length) return true;
  return TILES[tile]!.includes(end === 'left' ? line[0]!.a : line[line.length - 1]!.b);
}

export const playable = (s: Pick<DominoState, 'line' | 'opener'>, hand: readonly number[]) =>
  hand.filter((t) => (s.opener !== null ? t === s.opener : fits(s.line, t, 'left') || fits(s.line, t, 'right')));

const bad = (code: string, message: string): ValidationResult => ({ ok: false, code, message });
const seated = (s: DominoState) => s.players.filter((p) => !s.left.includes(p));
const clock = (s: DominoState, now: number) => (s.turnSeconds ? now + s.turnSeconds * 1000 : null);

function end(s: DominoState, winners: string[], reason: string) {
  s.turn = null;
  s.deadline = null;
  const won = winners.length === 1;
  s.outcome = { status: won ? 'WIN' : 'DRAW', winnerIds: won ? winners : [], scores: Object.fromEntries(s.players.map((p) => [p, pips(s.hands[p]!)])), reason };
}

function advance(s: DominoState, now: number) {
  const i = s.players.indexOf(s.turn!) + 1;
  s.turn = [...s.players.slice(i), ...s.players.slice(0, i)].find((p) => !s.left.includes(p))!;
  s.deadline = clock(s, now);
}

function act(state: DominoState, a: Action, now: number): DominoState {
  const s = structuredClone(state);
  const pid = s.turn!;
  if (a.type === 'draw') {
    s.hands[pid]!.push(s.boneyard.pop()!);
    s.deadline = clock(s, now);
  } else if (a.type === 'pass') {
    if (++s.passes >= seated(s).length) {
      const low = Math.min(...seated(s).map((p) => pips(s.hands[p]!)));
      end(s, seated(s).filter((p) => pips(s.hands[p]!) === low), 'blocked');
    } else advance(s, now);
  } else {
    const [x, y] = TILES[a.tile]!;
    if (!s.line.length) s.line.push({ tile: a.tile, a: x, b: y });
    else if (a.end === 'left') {
      const open = s.line[0]!.a;
      s.line.unshift({ tile: a.tile, a: x === open ? y : x, b: open });
    } else {
      const open = s.line[s.line.length - 1]!.b;
      s.line.push({ tile: a.tile, a: open, b: x === open ? y : x });
    }
    s.hands[pid] = s.hands[pid]!.filter((t) => t !== a.tile);
    s.opener = null;
    s.passes = 0;
    if (!s.hands[pid]!.length) end(s, [pid], 'finished');
    else advance(s, now);
  }
  return s;
}

export const domino: GameEngine<DominoState, DominoPublicState, DominoPrivateState> = {
  meta: { code: 'domino', name: 'Domino', minPlayers: 2, maxPlayers: 4, rulesVersion: '1.0.0' },

  parseSettings: (raw) => settingsSchema.parse(raw ?? {}),

  createInitialState({ playerIds, settings }, ctx) {
    if (playerIds.length < 2 || playerIds.length > 4) throw new Error('domino: cần 2–4 người chơi');
    const { turnSeconds } = settingsSchema.parse(settings ?? {});
    const boneyard = shuffle(TILES.map((_, i) => i), ctx.rng);
    const hands = Object.fromEntries(playerIds.map((p) => [p, boneyard.splice(0, 7)]));
    const weight = (t: number) => (TILES[t]![0] === TILES[t]![1] ? 1000 : 0) + pips([t]) * 7 + TILES[t]![1];
    const opener = Object.values(hands).flat().reduce((best, t) => (weight(t) > weight(best) ? t : best));
    return {
      players: [...playerIds], left: [], hands, boneyard, line: [], opener,
      turn: playerIds.find((p) => hands[p]!.includes(opener))!, passes: 0,
      turnSeconds, deadline: turnSeconds ? ctx.now + turnSeconds * 1000 : null, outcome: null,
    };
  },

  validateAction(s, pid, raw) {
    const parsed = actionSchema.safeParse(raw);
    if (!parsed.success) return bad('BAD_ACTION', 'Hành động không hợp lệ');
    if (!s.players.includes(pid) || s.left.includes(pid)) return bad('NOT_A_PLAYER', 'Bạn không phải người chơi trong ván này');
    if (s.outcome) return bad('GAME_OVER', 'Ván đã kết thúc');
    if (s.turn !== pid) return bad('NOT_YOUR_TURN', 'Chưa đến lượt bạn');
    const a = parsed.data;
    const hand = s.hands[pid]!;
    if (a.type === 'play') {
      if (!hand.includes(a.tile)) return bad('TILE_NOT_IN_HAND', 'Bạn không có quân này');
      if (s.opener !== null && a.tile !== s.opener) return bad('MUST_OPEN', 'Lượt đầu phải đánh quân mở bàn');
      return fits(s.line, a.tile, a.end) ? { ok: true } : bad('NO_MATCH', 'Quân không khớp đầu này');
    }
    if (playable(s, hand).length) return bad('HAS_MOVE', 'Bạn còn quân đánh được');
    if (a.type === 'draw') return s.boneyard.length ? { ok: true } : bad('EMPTY', 'Hết bài để rút');
    return s.boneyard.length ? bad('MUST_DRAW', 'Còn bài, bạn phải rút') : { ok: true };
  },

  applyAction: (s, _pid, raw, ctx) => act(s, actionSchema.parse(raw), ctx.now),

  getPublicState: (s) => ({
    players: s.players.map((id) => ({ id, count: s.hands[id]!.length, left: s.left.includes(id), hand: s.outcome ? s.hands[id]! : null })),
    line: s.line, boneyard: s.boneyard.length, opener: s.opener, turn: s.turn, deadline: s.deadline, finished: !!s.outcome,
  }),

  getPrivateState(s, pid) {
    const hand = s.hands[pid];
    return hand && !s.left.includes(pid) ? { hand } : null;
  },

  checkOutcome: (s) => s.outcome,
  nextDeadline: (s) => (s.outcome ? null : s.deadline),

  onTimeout(state, ctx) {
    if (state.outcome || state.deadline === null || ctx.now < state.deadline || !state.turn) return state;
    let s = state;
    while (!playable(s, s.hands[s.turn!]!).length && s.boneyard.length) s = act(s, { type: 'draw' }, ctx.now);
    const tile = playable(s, s.hands[s.turn!]!)[0];
    if (tile === undefined) return act(s, { type: 'pass' }, ctx.now);
    return act(s, { type: 'play', tile, end: fits(s.line, tile, 'left') ? 'left' : 'right' }, ctx.now);
  },

  onPlayerLeave(state, pid, ctx) {
    if (state.outcome || !state.players.includes(pid) || state.left.includes(pid)) return state;
    const s = structuredClone(state);
    s.left.push(pid);
    if (seated(s).length < 2) {
      end(s, seated(s), 'left');
      return s;
    }
    if (s.opener !== null && s.hands[pid]!.includes(s.opener)) s.opener = null;
    s.passes = 0;
    if (s.turn === pid) advance(s, ctx.now);
    return s;
  },
};
