/**
 * Tiến lên miền Nam, rules v1.0.0 (standard Southern Vietnamese rules):
 * - 52 cards, 13 each, 2–4 players. Card id 0..51 = rank*4 + suit; rank 0..12 = 3,4,…,K,A,2; suit 0..3 = ♠♣♦♥.
 *   So a higher id is always a stronger card (rank first, then suit).
 * - First match in a room: the holder of the lowest dealt card leads and must include it (3♠ when it is dealt;
 *   with 2–3 players 3♠ may stay in the undealt stock, then the lowest dealt card takes its place).
 * - Later matches: the previous winner leads with any combo; if they are gone, the lowest-card holder does.
 * - Combos: single, pair, triple, straight (3+ consecutive ranks, no 2), double straight (đôi thông, 3+
 *   consecutive pairs, no 2), four of a kind (tứ quý). Beat = same type and length, higher top card.
 * - Chặt heo: 3 đôi thông beats a single 2; tứ quý beats a single 2, a pair of 2s or 3 đôi thông;
 *   4 đôi thông beats a single 2, a pair of 2s, 3 đôi thông and tứ quý.
 * - Passing (bỏ lượt) locks you out until the trick resets. When everyone else has passed, the last player
 *   to play leads freely; if that player already went out, the next active seat after them leads.
 * - Players who empty their hand finish in order; the game ends when one player remains. First finisher wins.
 * - Tới trắng (setting `instantWin`, default on): four 2s, 6 pairs, 5 consecutive pairs or sảnh rồng (3→A)
 *   in the dealt hand wins at once (first qualifying seat).
 * - Turn clock `turnSeconds` (0 = off, else 10–120, default 30): on timeout auto-pass, or play the lowest
 *   card as a single when leading.
 * - A leaver is ranked last (below everyone still playing) and play continues; ends if one remains.
 */
import { z } from 'zod';
import type { GameEngine, GameOutcome, ValidationResult } from '../../engine';
import { shuffle } from '../../rng';

export type ComboType = 'single' | 'pair' | 'triple' | 'four' | 'straight' | 'dstraight';
export interface Combo { type: ComboType; len: number; top: number }
export type InstantKind = 'four2' | 'sixPairs' | 'fivePairRun' | 'dragon';

export type TienLenEvent =
  | { kind: 'start'; by: string }
  | { kind: 'play'; by: string; cards: number[]; chop: boolean }
  | { kind: 'pass'; by: string; auto: boolean }
  | { kind: 'reset'; by: string }
  | { kind: 'leave'; by: string }
  | { kind: 'instant'; by: string; win: InstantKind };

export interface TienLenState {
  /** Seat order. */
  players: string[];
  hands: Record<string, number[]>;
  /** Current trick: last combo played, or null when the player to move leads freely. */
  pile: { cards: number[]; combo: Combo; by: string } | null;
  /** Players locked out of the current trick. */
  passed: string[];
  turn: string | null;
  /** Card the opening play must include, null after the first play. */
  mustInclude: number | null;
  finished: string[];
  left: string[];
  instantWin: { by: string; win: InstantKind; hand: number[] } | null;
  lastEvent: TienLenEvent;
  turnSeconds: number;
  deadline: number | null;
  outcome: GameOutcome | null;
}

export interface TienLenPublicState {
  players: { id: string; count: number; passed: boolean; finishedRank: number | null; left: boolean }[];
  pile: TienLenState['pile'];
  turn: string | null;
  mustInclude: number | null;
  /** Finishing order so far; once over, the full ranking (winner first, leavers last). */
  ranking: string[];
  instantWin: TienLenState['instantWin'];
  lastEvent: TienLenEvent;
  deadline: number | null;
  finished: boolean;
}

export interface TienLenPrivateState { hand: number[] }

const settingsSchema = z.object({
  turnSeconds: z.union([z.literal(0), z.number().int().min(10).max(120)]).default(30),
  instantWin: z.boolean().default(true),
});

const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('play'), cards: z.array(z.number().int().min(0).max(51)).min(1).max(13) }),
  z.object({ type: z.literal('pass') }),
]);

export const rankOf = (c: number) => c >> 2;
export const suitOf = (c: number) => c & 3;
const TWO = 12;

/** Combo formed by these cards, or null if they are not a legal combo. */
export function comboOf(cards: readonly number[]): Combo | null {
  const cs = [...cards].sort((a, b) => a - b);
  const n = cs.length;
  if (n === 0 || new Set(cs).size !== n) return null;
  const r = cs.map(rankOf);
  const top = cs[n - 1]!;
  if (r.every((x) => x === r[0])) {
    const t = ([null, 'single', 'pair', 'triple', 'four'] as const)[n];
    return t ? { type: t, len: n, top } : null;
  }
  if (r[n - 1] === TWO) return null;
  if (n >= 3 && r.every((x, i) => i === 0 || x === r[i - 1]! + 1)) return { type: 'straight', len: n, top };
  if (n >= 6 && n % 2 === 0 && r.every((x, i) => (i % 2 ? x === r[i - 1] : i === 0 || x === r[i - 1]! + 1)))
    return { type: 'dstraight', len: n, top };
  return null;
}

/** Does `cur` beat `prev` (incl. chặt heo)? */
export function beats(prev: Combo, cur: Combo): boolean {
  if (cur.type === prev.type && cur.len === prev.len) return cur.top > prev.top;
  const twos = rankOf(prev.top) === TWO && (prev.type === 'single' || prev.type === 'pair');
  const threePairs = prev.type === 'dstraight' && prev.len === 6;
  if (cur.type === 'dstraight' && cur.len === 6) return twos && prev.type === 'single';
  if (cur.type === 'four') return twos || threePairs;
  if (cur.type === 'dstraight' && cur.len === 8) return twos || threePairs || prev.type === 'four';
  return false;
}

const isChop = (prev: Combo, cur: Combo) => cur.type !== prev.type || cur.len !== prev.len;

/** Tới trắng kind for a dealt 13-card hand, or null. */
export function instantWinOf(hand: readonly number[]): InstantKind | null {
  const count = Array<number>(13).fill(0);
  for (const c of hand) count[rankOf(c)]!++;
  if (count[TWO] === 4) return 'four2';
  if (count.slice(0, TWO).every((x) => x > 0)) return 'dragon';
  if (count.reduce((s, x) => s + (x >> 1), 0) >= 6) return 'sixPairs';
  let run = 0;
  for (let i = 0; i < TWO; i++) {
    run = count[i]! >= 2 ? run + 1 : 0;
    if (run >= 5) return 'fivePairRun';
  }
  return null;
}

const bad = (code: string, message: string): ValidationResult => ({ ok: false, code, message });
const active = (s: TienLenState) => s.players.filter((p) => !s.finished.includes(p) && !s.left.includes(p));
const sorted = (cs: number[]) => [...cs].sort((a, b) => a - b);

/** Next seat after `from` (cyclic, `from` excluded unless it is the only match) satisfying `ok`. */
function nextSeat(s: TienLenState, from: string, ok: (p: string) => boolean): string | null {
  const i = s.players.indexOf(from), n = s.players.length;
  for (let k = 1; k <= n; k++) {
    const p = s.players[(i + k) % n]!;
    if (ok(p)) return p;
  }
  return null;
}

function ranking(s: TienLenState): string[] {
  return [...s.finished, ...active(s), ...[...s.left].reverse()];
}

/** Penalty points for cards left in hand (used as match scores / "tài sản" ván). */
function cardPenalty(card: number): number {
  const rank = Math.floor(card / 4);
  if (rank === 12) return 5;
  if (rank >= 10) return 10;
  return rank + 3;
}

function settleScores(s: TienLenState, winner: string): Record<string, number> {
  let pot = 0;
  const scores: Record<string, number> = {};
  for (const p of s.players) {
    if (p === winner) continue;
    const pen = s.hands[p]!.reduce((a, c) => a + cardPenalty(c), 0);
    scores[p] = -pen;
    pot += pen;
  }
  scores[winner] = pot;
  return scores;
}

function endIfOver(s: TienLenState, reason: string): boolean {
  if (active(s).length > 1) return false;
  const order = ranking(s);
  s.finished = order.filter((p) => !s.left.includes(p));
  s.turn = null;
  s.deadline = null;
  const winner = order[0]!;
  s.outcome = { status: 'WIN', winnerIds: [winner], scores: settleScores(s, winner), reason };
  return true;
}

/** Move the turn on after `from` acted; resets the trick when nobody left can answer it. */
function advance(s: TienLenState, from: string, now: number) {
  const live = active(s);
  const canAnswer = live.filter((p) => !s.passed.includes(p) && p !== s.pile?.by);
  if (s.pile && canAnswer.length === 0) {
    const owner = s.pile.by;
    s.turn = live.includes(owner) ? owner : nextSeat(s, owner, (p) => live.includes(p));
    s.pile = null;
    s.passed = [];
    s.lastEvent = s.lastEvent.kind === 'play' ? s.lastEvent : { kind: 'reset', by: s.turn! };
  } else {
    s.turn = nextSeat(s, from, (p) => live.includes(p) && !s.passed.includes(p) && p !== s.pile?.by);
  }
  s.deadline = s.turnSeconds ? now + s.turnSeconds * 1000 : null;
}

function doPlay(state: TienLenState, pid: string, cards: number[], now: number): TienLenState {
  const s = structuredClone(state);
  const combo = comboOf(cards)!;
  const chop = !!s.pile && isChop(s.pile.combo, combo);
  s.hands[pid] = s.hands[pid]!.filter((c) => !cards.includes(c));
  s.pile = { cards: sorted(cards), combo, by: pid };
  s.mustInclude = null;
  s.lastEvent = { kind: 'play', by: pid, cards: sorted(cards), chop };
  if (s.hands[pid]!.length === 0) {
    s.finished.push(pid);
    if (endIfOver(s, 'finished')) return s;
  }
  advance(s, pid, now);
  return s;
}

function doPass(state: TienLenState, pid: string, now: number, auto: boolean): TienLenState {
  const s = structuredClone(state);
  s.passed.push(pid);
  s.lastEvent = { kind: 'pass', by: pid, auto };
  advance(s, pid, now);
  return s;
}

export const tienlen: GameEngine<TienLenState, TienLenPublicState, TienLenPrivateState> = {
  meta: { code: 'tienlen', name: 'Tiến lên', minPlayers: 2, maxPlayers: 4, rulesVersion: '1.0.0' },

  parseSettings(raw) {
    return settingsSchema.parse(raw ?? {});
  },

  createInitialState({ playerIds, settings, previousWinnerId }, ctx) {
    if (playerIds.length < 2 || playerIds.length > 4) throw new Error('tienlen: cần 2–4 người chơi');
    const { turnSeconds, instantWin } = settingsSchema.parse(settings ?? {});
    const deck = shuffle(Array.from({ length: 52 }, (_, i) => i), ctx.rng);
    const hands: Record<string, number[]> = {};
    playerIds.forEach((p, i) => (hands[p] = sorted(deck.slice(i * 13, i * 13 + 13))));
    const lowest = Math.min(...Object.values(hands).flat());
    const leader = playerIds.find((p) => p === previousWinnerId) ?? playerIds.find((p) => hands[p]!.includes(lowest))!;
    const s: TienLenState = {
      players: [...playerIds], hands, pile: null, passed: [], turn: leader, mustInclude: previousWinnerId === undefined ? lowest : null,
      finished: [], left: [], instantWin: null, lastEvent: { kind: 'start', by: leader },
      turnSeconds, deadline: turnSeconds ? ctx.now + turnSeconds * 1000 : null, outcome: null,
    };
    if (instantWin) {
      for (const p of playerIds) {
        const win = instantWinOf(hands[p]!);
        if (!win) continue;
        s.instantWin = { by: p, win, hand: hands[p]! };
        s.lastEvent = { kind: 'instant', by: p, win };
        s.finished = [p, ...playerIds.filter((q) => q !== p)];
        s.turn = null;
        s.deadline = null;
        s.mustInclude = null;
        s.outcome = { status: 'WIN', winnerIds: [p], scores: settleScores(s, p), reason: 'instant_win' };
        break;
      }
    }
    return s;
  },

  validateAction(s, pid, raw) {
    const parsed = actionSchema.safeParse(raw);
    if (!parsed.success) return bad('BAD_ACTION', 'Hành động không hợp lệ');
    if (!s.players.includes(pid) || s.left.includes(pid)) return bad('NOT_A_PLAYER', 'Bạn không phải người chơi trong ván này');
    if (s.outcome) return bad('GAME_OVER', 'Ván đã kết thúc');
    if (s.turn !== pid) return bad('NOT_YOUR_TURN', 'Chưa đến lượt bạn');
    const a = parsed.data;
    if (a.type === 'pass') return s.pile ? { ok: true } : bad('CANNOT_PASS', 'Bạn đang được đánh tự do, không thể bỏ lượt');
    const hand = s.hands[pid]!;
    if (new Set(a.cards).size !== a.cards.length || a.cards.some((c) => !hand.includes(c)))
      return bad('CARD_NOT_IN_HAND', 'Bạn không có những lá bài này');
    const combo = comboOf(a.cards);
    if (!combo) return bad('INVALID_COMBO', 'Bộ bài không hợp lệ');
    if (s.mustInclude !== null && !a.cards.includes(s.mustInclude))
      return bad('MUST_INCLUDE_LOWEST', 'Lượt đầu phải đánh kèm lá nhỏ nhất (3♠)');
    if (s.pile && !beats(s.pile.combo, combo)) return bad('CANNOT_BEAT', 'Bộ bài không chặn được bài trên bàn');
    return { ok: true };
  },

  applyAction(s, pid, raw, ctx) {
    const a = actionSchema.parse(raw);
    return a.type === 'pass' ? doPass(s, pid, ctx.now, false) : doPlay(s, pid, a.cards, ctx.now);
  },

  getPublicState(s) {
    return {
      players: s.players.map((id) => ({
        id,
        count: s.hands[id]!.length,
        passed: s.passed.includes(id),
        finishedRank: s.finished.includes(id) ? s.finished.indexOf(id) + 1 : null,
        left: s.left.includes(id),
      })),
      pile: s.pile,
      turn: s.turn,
      mustInclude: s.mustInclude,
      ranking: s.outcome ? ranking(s) : [...s.finished],
      instantWin: s.instantWin,
      lastEvent: s.lastEvent,
      deadline: s.deadline,
      finished: !!s.outcome,
    };
  },

  getPrivateState(s, pid) {
    const hand = s.hands[pid];
    return hand && !s.left.includes(pid) ? { hand: sorted(hand) } : null;
  },

  checkOutcome: (s) => s.outcome,
  nextDeadline: (s) => (s.outcome ? null : s.deadline),

  onTimeout(s, ctx) {
    if (s.outcome || s.deadline === null || ctx.now < s.deadline || !s.turn) return s;
    if (s.pile) return doPass(s, s.turn, ctx.now, true);
    return doPlay(s, s.turn, [Math.min(...s.hands[s.turn]!)], ctx.now); // lowest card = mustInclude on the opening play
  },

  onPlayerLeave(state, pid, ctx) {
    if (state.outcome || !active(state).includes(pid)) return state;
    const s = structuredClone(state);
    s.left.push(pid);
    s.lastEvent = { kind: 'leave', by: pid };
    if (endIfOver(s, 'left')) return s;
    if (s.mustInclude !== null && s.hands[pid]!.includes(s.mustInclude)) s.mustInclude = null; // opener gone: next leads freely
    if (s.turn === pid) advance(s, pid, ctx.now);
    return s;
  },
};
