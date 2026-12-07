/**
 * Xì dách (luật Việt Nam), rules v2.0.0. Game code stays `blackjack` so match history and stats carry over.
 * - 52 cards, 2–8 players. Card id 0..51 = rank*4 + suit; rank 0..12 = A,2,…,K.
 * - One player is the dealer (nhà cái); the seat rotates each round. `loops` = times each player deals.
 * - Ace: 10 or 11 with two cards, 1 or 10 with three, 1 with four or five (best total not over 21).
 * - Strength: xì bàn (two aces) > xì dách (ace + 10/J/Q/K) > ngũ linh (5 cards ≤ 21) > points > quắc (> 21).
 *   Two ngũ linh: the lower total wins. Equal strength (including both quắc) is a tie.
 * - Xì bàn / xì dách are shown at once. A dealer holding one ends the round immediately.
 * - Players must draw below 16, the dealer below 15. A busted hand stays hidden until the reveal.
 * - Points only, no betting: the winner of each dealer–player pair takes 1 (2 with xì bàn or ngũ linh).
 * - A leaver forfeits 1 point to the dealer; if the dealer leaves, the round is void.
 */
import { z } from 'zod';
import type { GameEngine, GameOutcome, ValidationResult } from '../../engine';
import { shuffle, type Rng } from '../../rng';

export type HandKind = 'xiban' | 'xidach' | 'ngulinh' | 'points' | 'bust';

export interface XiDachState {
  players: string[];
  left: string[];
  hands: Record<string, number[]>;
  deck: number[];
  dealer: string;
  turn: string | null;
  /** Players who have stood this round (or were settled at the deal). */
  done: string[];
  round: number;
  totalRounds: number;
  phase: 'play' | 'reveal' | 'over';
  scores: Record<string, number>;
  /** Points won or lost this round, filled at the reveal. */
  deltas: Record<string, number>;
  turnSeconds: number;
  deadline: number | null;
  outcome: GameOutcome | null;
}

export interface XiDachPublicState {
  players: { id: string; count: number; cards: number[] | null; done: boolean; left: boolean; score: number; delta: number | null }[];
  dealer: string;
  turn: string | null;
  round: number;
  totalRounds: number;
  phase: XiDachState['phase'];
  deadline: number | null;
}

export interface XiDachPrivateState { hand: number[] }

const REVEAL_MS = 8000;
const settingsSchema = z.object({
  turnSeconds: z.union([z.literal(0), z.number().int().min(10).max(120)]).default(30),
  loops: z.number().int().min(1).max(5).default(2),
});
const actionSchema = z.object({ type: z.enum(['hit', 'stand']) });

export const rankOf = (c: number) => c >> 2;
export const suitOf = (c: number) => c & 3;

export function totalOf(cards: readonly number[]): number {
  const ace = cards.length <= 2 ? [10, 11] : cards.length === 3 ? [1, 10] : [1];
  let totals = [0];
  for (const c of cards) {
    const values = rankOf(c) === 0 ? ace : [Math.min(rankOf(c) + 1, 10)];
    totals = [...new Set(totals.flatMap((t) => values.map((v) => t + v)))];
  }
  const fit = totals.filter((t) => t <= 21);
  return fit.length ? Math.max(...fit) : Math.min(...totals);
}

export function kindOf(cards: readonly number[]): HandKind {
  if (cards.length === 2) {
    const [lo, hi] = cards.map(rankOf).sort((a, b) => a - b) as [number, number];
    if (lo === 0 && hi === 0) return 'xiban';
    if (lo === 0 && hi >= 9) return 'xidach';
  }
  if (totalOf(cards) > 21) return 'bust';
  return cards.length === 5 ? 'ngulinh' : 'points';
}

const STRENGTH: Record<HandKind, number> = { xiban: 4, xidach: 3, ngulinh: 2, points: 1, bust: 0 };

/** >0 when hand `a` beats hand `b`, <0 when it loses, 0 for a tie. */
export function compare(a: readonly number[], b: readonly number[]): number {
  const ka = kindOf(a), kb = kindOf(b);
  if (ka !== kb) return STRENGTH[ka] - STRENGTH[kb];
  if (ka === 'points') return totalOf(a) - totalOf(b);
  return ka === 'ngulinh' ? totalOf(b) - totalOf(a) : 0;
}

export const minStand = (isDealer: boolean) => (isDealer ? 15 : 16);
export const canHit = (hand: readonly number[]) => hand.length < 5 && totalOf(hand) < 21;
export const canStand = (hand: readonly number[], isDealer: boolean) => hand.length === 5 || totalOf(hand) >= minStand(isDealer);

const special = (hand: readonly number[]) => ['xiban', 'xidach'].includes(kindOf(hand));
const bad = (code: string, message: string): ValidationResult => ({ ok: false, code, message });
const seated = (s: XiDachState) => s.players.filter((p) => !s.left.includes(p));
const clock = (s: XiDachState, now: number) => (s.turnSeconds ? now + s.turnSeconds * 1000 : null);
/** Seats after the dealer, dealer last. */
const afterDealer = (s: XiDachState) => {
  const i = s.players.indexOf(s.dealer) + 1;
  return [...s.players.slice(i), ...s.players.slice(0, i)].filter((p) => !s.left.includes(p));
};

function reveal(s: XiDachState, now: number) {
  s.deltas = Object.fromEntries(s.players.map((p) => [p, 0]));
  const dealer = s.hands[s.dealer]!;
  for (const p of seated(s)) {
    const c = p === s.dealer ? 0 : compare(s.hands[p]!, dealer);
    if (!c) continue;
    const kind = kindOf(c > 0 ? s.hands[p]! : dealer);
    const points = (kind === 'xiban' || kind === 'ngulinh' ? 2 : 1) * Math.sign(c);
    s.deltas[p] = points;
    s.deltas[s.dealer]! -= points;
  }
  for (const p of s.players) s.scores[p]! += s.deltas[p]!;
  s.phase = 'reveal';
  s.turn = null;
  s.deadline = now + REVEAL_MS;
}

function advance(s: XiDachState, now: number) {
  s.turn = afterDealer(s).find((p) => !s.done.includes(p)) ?? null;
  if (!s.turn) return reveal(s, now);
  s.deadline = clock(s, now);
}

function deal(s: XiDachState, now: number, rng: Rng) {
  s.deck = shuffle(Array.from({ length: 52 }, (_, i) => i), rng);
  s.hands = Object.fromEntries(s.players.map((p) => [p, s.left.includes(p) ? [] : s.deck.splice(0, 2)]));
  s.deltas = {};
  s.phase = 'play';
  s.done = seated(s).filter((p) => special(s.hands[p]!));
  if (s.done.includes(s.dealer)) return reveal(s, now);
  advance(s, now);
}

function finish(s: XiDachState, reason: string) {
  const live = seated(s);
  const best = Math.max(...live.map((p) => s.scores[p]!));
  const winners = live.filter((p) => s.scores[p] === best);
  const draw = live.length > 1 && winners.length === live.length;
  s.phase = 'over';
  s.turn = null;
  s.deadline = null;
  s.outcome = { status: draw ? 'DRAW' : 'WIN', winnerIds: draw ? [] : winners, scores: { ...s.scores }, reason };
}

function nextRound(s: XiDachState, now: number, rng: Rng) {
  if (s.round >= s.totalRounds) return finish(s, 'game_end');
  s.round++;
  s.dealer = afterDealer(s)[0]!;
  deal(s, now, rng);
}

function act(state: XiDachState, pid: string, type: 'hit' | 'stand', now: number): XiDachState {
  const s = structuredClone(state);
  if (type === 'hit') {
    s.hands[pid]!.push(s.deck.shift()!);
    s.deadline = clock(s, now);
  } else {
    s.done.push(pid);
    advance(s, now);
  }
  return s;
}

export const xidach: GameEngine<XiDachState, XiDachPublicState, XiDachPrivateState> = {
  meta: { code: 'blackjack', name: 'Xì dách', minPlayers: 2, maxPlayers: 8, rulesVersion: '2.0.0' },

  parseSettings: (raw) => settingsSchema.parse(raw ?? {}),

  createInitialState({ playerIds, settings }, ctx) {
    if (playerIds.length < 2 || playerIds.length > 8) throw new Error('xidach: cần 2–8 người chơi');
    const { turnSeconds, loops } = settingsSchema.parse(settings ?? {});
    const s: XiDachState = {
      players: [...playerIds], left: [], hands: {}, deck: [], dealer: playerIds[0]!, turn: null, done: [],
      round: 1, totalRounds: loops * playerIds.length, phase: 'play',
      scores: Object.fromEntries(playerIds.map((p) => [p, 0])), deltas: {}, turnSeconds, deadline: null, outcome: null,
    };
    deal(s, ctx.now, ctx.rng);
    return s;
  },

  validateAction(s, pid, raw) {
    const a = actionSchema.safeParse(raw);
    if (!a.success) return bad('BAD_ACTION', 'Hành động không hợp lệ');
    if (!s.players.includes(pid) || s.left.includes(pid)) return bad('NOT_A_PLAYER', 'Bạn không phải người chơi trong ván này');
    if (s.outcome) return bad('GAME_OVER', 'Ván đã kết thúc');
    if (s.turn !== pid) return bad('NOT_YOUR_TURN', 'Chưa đến lượt bạn');
    const hand = s.hands[pid]!;
    if (a.data.type === 'hit') return canHit(hand) ? { ok: true } : bad('CANNOT_HIT', 'Bạn không thể rút thêm');
    return canStand(hand, pid === s.dealer) ? { ok: true } : bad('TOO_LOW', `Chưa đủ ${minStand(pid === s.dealer)} điểm, phải rút thêm`);
  },

  applyAction: (s, pid, raw, ctx) => act(s, pid, actionSchema.parse(raw).type, ctx.now),

  getPublicState(s) {
    const shown = s.phase !== 'play';
    return {
      players: s.players.map((id) => ({
        id,
        count: s.hands[id]!.length,
        cards: shown || special(s.hands[id]!) ? s.hands[id]! : null,
        done: s.done.includes(id),
        left: s.left.includes(id),
        score: s.scores[id]!,
        delta: shown ? (s.deltas[id] ?? null) : null,
      })),
      dealer: s.dealer, turn: s.turn, round: s.round, totalRounds: s.totalRounds, phase: s.phase, deadline: s.deadline,
    };
  },

  getPrivateState(s, pid) {
    const hand = s.hands[pid];
    return hand && !s.left.includes(pid) ? { hand } : null;
  },

  checkOutcome: (s) => s.outcome,
  nextDeadline: (s) => (s.outcome ? null : s.deadline),

  onTimeout(state, ctx) {
    if (state.outcome || state.deadline === null || ctx.now < state.deadline) return state;
    if (state.phase === 'reveal') {
      const s = structuredClone(state);
      nextRound(s, ctx.now, ctx.rng);
      return s;
    }
    const pid = state.turn!;
    let s = state;
    while (!canStand(s.hands[pid]!, pid === s.dealer) && canHit(s.hands[pid]!)) s = act(s, pid, 'hit', ctx.now);
    return act(s, pid, 'stand', ctx.now);
  },

  onPlayerLeave(state, pid, ctx) {
    if (state.outcome || !state.players.includes(pid) || state.left.includes(pid)) return state;
    const s = structuredClone(state);
    s.left.push(pid);
    if (seated(s).length < 2) finish(s, 'left');
    else if (s.phase !== 'play') return s;
    else if (pid === s.dealer) nextRound(s, ctx.now, ctx.rng);
    else {
      s.scores[pid]! -= 1;
      s.scores[s.dealer]! += 1;
      if (s.turn === pid) advance(s, ctx.now);
    }
    return s;
  },
};
