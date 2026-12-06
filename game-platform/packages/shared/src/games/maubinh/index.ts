/**
 * Mậu binh (Binh xập xám), rules v1.0.0. Written from the common public rules; choices documented here:
 * - 52 cards, 13 each, 2–4 players. Card id = rank + suit: ranks "23456789TJQKA", suits S(♠) C(♣) D(♦) H(♥).
 * - Arrangement `rows` = [chi 1 (bottom, 5), chi 2 (middle, 5), chi 3 (top, 3)]; needs chi1 ≥ chi2 ≥ chi3 by poker rank,
 *   else "binh lủng". Top hand only ranks high card / pair / trips. A-2-3-4-5 is the lowest straight. Suits never break ties.
 * - Phase 'arrange': everyone sends {type:'arrange', rows, done}. Can change any time until all done or the timer ends.
 *   Timeout: a not-done player keeps a saved valid arrangement, otherwise the server auto-arranges (autoArrange).
 * - Phase 'reveal' (pause `revealSeconds`), then the next round is dealt. After the last round the game finishes.
 * - Each pair compares chi by chi: the chi winner gets that chi's weight (else 1):
 *   chi 1: thùng phá sảnh 5, tứ quý 4 · chi 2: thùng phá sảnh 10, tứ quý 8, cù lũ 2 · chi 3: sám cô 3. Equal chi = 0.
 *   Sập hầm (one side wins all 3 chi): the pair's points are doubled.
 * - Binh lủng vs a valid hand: counted as losing all 3 chi (with the winner's weights) and sập hầm. Both lủng: 0.
 * - Mậu binh tới trắng (`instantWin`, default on), checked on the 13 dealt cards, beats any normal or lủng hand:
 *   sảnh rồng (13 distinct ranks) 24 · 3 thùng 6 · 3 sảnh 6 · 6 đôi 6; between two of them the higher kind
 *   (rồng > 3 thùng > 3 sảnh > 6 đôi) takes its points, same kind = 0.
 * - No "sập làng" (bonus for beating every opponent).
 * - A player who leaves forfeits: their remaining hands count as lủng and they cannot win. One player left = they win.
 * - Outcome: highest total wins; several tied at the top share the win; everyone tied = DRAW.
 */
import { z } from 'zod';
import type { GameEngine, GameOutcome } from '../../engine';
import { shuffle } from '../../rng';

export type Rows = [string[], string[], string[]];
export type InstantKind = 'rong' | 'thung3' | 'sanh3' | 'doi6';

export const RANKS = '23456789TJQKA';
export const SUITS = 'SCDH';
export const DECK: string[] = [...RANKS].flatMap((r) => [...SUITS].map((s) => r + s));
export const HAND_NAMES = ['Mậu thầu', 'Đôi', 'Thú', 'Sám cô', 'Sảnh', 'Thùng', 'Cù lũ', 'Tứ quý', 'Thùng phá sảnh'] as const;
export const INSTANT: Record<InstantKind, { name: string; rank: number; points: number }> = {
  rong: { name: 'Sảnh rồng', rank: 4, points: 24 },
  thung3: { name: '3 thùng', rank: 3, points: 6 },
  sanh3: { name: '3 sảnh', rank: 2, points: 6 },
  doi6: { name: '6 đôi', rank: 1, points: 6 },
};

const rankOf = (c: string) => RANKS.indexOf(c[0]!) + 2;
const suitOf = (c: string) => SUITS.indexOf(c[1]!);
/** Sort strongest first (rank desc, then suit). */
export const sortCards = (cs: readonly string[]) => [...cs].sort((a, b) => rankOf(b) - rankOf(a) || suitOf(a) - suitOf(b));

// ---------- evaluator ----------

const BASE = 15 ** 5;
/** Comparable value: category * 15^5 + up to 5 tiebreak ranks in base 15 (3-card hands pad with 0). */
function valueOf(rs: number[], ss: number[]): number {
  const cnt = new Array<number>(15).fill(0);
  for (const r of rs) cnt[r]!++;
  const groups: [number, number][] = [];
  for (let r = 14; r >= 2; r--) if (cnt[r]) groups.push([cnt[r]!, r]);
  groups.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  let tb = groups.map((g) => g[1]);
  let cat: number;
  const five = rs.length === 5;
  const flush = five && ss.every((s) => s === ss[0]);
  let straight = 0;
  if (five && groups.length === 5) {
    if (tb[0]! - tb[4]! === 4) straight = tb[0]!;
    else if (tb.join() === '14,5,4,3,2') straight = 5;
  }
  const c0 = groups[0]![0], c1 = groups[1]?.[0] ?? 0;
  if (straight && flush) { cat = 8; tb = [straight]; }
  else if (c0 === 4) cat = 7;
  else if (c0 === 3 && c1 === 2) cat = 6;
  else if (flush) cat = 5;
  else if (straight) { cat = 4; tb = [straight]; }
  else if (c0 === 3) cat = 3;
  else if (c0 === 2 && c1 === 2) cat = 2;
  else if (c0 === 2) cat = 1;
  else cat = 0;
  let v = cat;
  for (let i = 0; i < 5; i++) v = v * 15 + (tb[i] ?? 0);
  return v;
}

export interface HandEval { cat: number; value: number; name: string }
/** Evaluate a 3- or 5-card chi. */
export function evaluate(cards: readonly string[]): HandEval {
  const value = valueOf(cards.map(rankOf), cards.map(suitOf));
  const cat = Math.floor(value / BASE);
  return { cat, value, name: HAND_NAMES[cat]! };
}

export const isFoul = (rows: Rows) => {
  const [a, b, c] = rows.map((r) => evaluate(r).value) as [number, number, number];
  return a < b || b < c;
};

/** Points a won chi is worth, by chi index (0 = bottom) and the winner's category. */
export function chiWeight(chi: number, cat: number): number {
  if (chi === 0) return cat === 8 ? 5 : cat === 7 ? 4 : 1;
  if (chi === 1) return cat === 8 ? 10 : cat === 7 ? 8 : cat === 6 ? 2 : 1;
  return cat === 3 ? 3 : 1;
}

// ---------- combinatorics on 13-bit masks ----------

const POP = Array.from({ length: 8192 }, (_, m) => { let c = 0; for (let x = m; x; x &= x - 1) c++; return c; });
const MASKS5 = POP.flatMap((p, m) => (p === 5 ? [m] : []));
const MASKS3 = POP.flatMap((p, m) => (p === 3 ? [m] : []));
const pick = (cards: readonly string[], mask: number) => cards.filter((_, i) => mask & (1 << i));

/**
 * Best valid (non-lủng) arrangement by a simple strength heuristic: sum of each chi's (category + tiebreak fraction
 * + bonus weight). Brute force over 1287 bottoms × 56 middles with value lookups, a few ms.
 */
export function autoArrange(hand: readonly string[]): Rows {
  if (hand.length !== 13) throw new Error('maubinh: autoArrange cần 13 lá');
  const rs = hand.map(rankOf), ss = hand.map(suitOf);
  const val = new Float64Array(8192);
  for (const m of [...MASKS5, ...MASKS3]) {
    const idx = [...Array(13).keys()].filter((i) => m & (1 << i));
    val[m] = valueOf(idx.map((i) => rs[i]!), idx.map((i) => ss[i]!));
  }
  const score = (v: number, chi: number) => v / BASE + chiWeight(chi, Math.floor(v / BASE));
  let best = -1, bestB = 0, bestM = 0;
  for (const b of MASKS5) {
    const rem = 8191 ^ b, vb = val[b]!, sb = score(vb, 0);
    for (let m = rem; m; m = (m - 1) & rem) {
      if (POP[m] !== 5) continue;
      const vm = val[m]!;
      if (vm > vb) continue;
      const t = rem ^ m, vt = val[t]!;
      if (vt > vm) continue;
      const s = sb + score(vm, 1) + score(vt, 2);
      if (s > best) { best = s; bestB = b; bestM = m; }
    }
  }
  const t = 8191 ^ bestB ^ bestM;
  return [sortCards(pick(hand, bestB)), sortCards(pick(hand, bestM)), sortCards(pick(hand, t))];
}

const isStraight3 = (rs: number[]) => {
  const s = [...rs].sort((a, b) => a - b).join();
  return s === '2,3,14' || (new Set(rs).size === 3 && Math.max(...rs) - Math.min(...rs) === 2);
};

/** Instant-win hand ("mậu binh tới trắng") in the 13 dealt cards; rows set for 3 thùng / 3 sảnh. */
export function findInstant(hand: readonly string[]): { kind: InstantKind; rows: Rows | null } | null {
  const rs = hand.map(rankOf), ss = hand.map(suitOf);
  if (new Set(rs).size === 13) return { kind: 'rong', rows: null };
  for (const kind of ['thung3', 'sanh3'] as const) {
    for (const t of MASKS3) {
      const ti = [...Array(13).keys()].filter((i) => t & (1 << i));
      const ok3 = kind === 'thung3' ? ti.every((i) => ss[i] === ss[ti[0]!]) : isStraight3(ti.map((i) => rs[i]!));
      if (!ok3) continue;
      const rem = 8191 ^ t;
      const low = rem & -rem; // fix one card in the first group to halve the search
      for (let m = rem; m; m = (m - 1) & rem) {
        if (POP[m] !== 5 || !(m & low)) continue;
        const groups = [m, rem ^ m].map((g) => evaluate(pick(hand, g)));
        const good = kind === 'thung3' ? groups.every((g) => g.cat === 5 || g.cat === 8) : groups.every((g) => g.cat === 4 || g.cat === 8);
        if (!good) continue;
        const [hi, lo] = groups[0]!.value >= groups[1]!.value ? [m, rem ^ m] : [rem ^ m, m];
        return { kind, rows: [sortCards(pick(hand, hi)), sortCards(pick(hand, lo)), sortCards(pick(hand, t))] };
      }
    }
  }
  const cnt = new Map<number, number>();
  for (const r of rs) cnt.set(r, (cnt.get(r) ?? 0) + 1);
  if ([...cnt.values()].reduce((n, c) => n + Math.floor(c / 2), 0) >= 6) return { kind: 'doi6', rows: null };
  return null;
}

// ---------- pair scoring ----------

export interface Seat { rows: Rows | null; foul: boolean; instant: InstantKind | null }
export interface PairResult {
  a: string;
  b: string;
  /** Per chi from a's view: 1 a wins, -1 b wins, 0 tie. null when decided by an instant hand or both lủng. */
  chi: [number, number, number] | null;
  sap: boolean;
  instant: boolean;
  /** Points a gains from b (negative = a pays). */
  points: number;
}

export function scorePair(a: string, A: Seat, b: string, B: Seat): PairResult {
  const r: PairResult = { a, b, chi: null, sap: false, instant: false, points: 0 };
  if (A.instant || B.instant) {
    const ia = A.instant ? INSTANT[A.instant].rank : 0, ib = B.instant ? INSTANT[B.instant].rank : 0;
    r.instant = true;
    r.points = ia > ib ? INSTANT[A.instant!].points : ib > ia ? -INSTANT[B.instant!].points : 0;
    return r;
  }
  if (A.foul && B.foul) return r;
  const ev = (s: Seat) => s.rows!.map((x) => evaluate(x));
  const ea = A.foul ? null : ev(A), eb = B.foul ? null : ev(B);
  const chi = [0, 1, 2].map((i) => (!ea ? -1 : !eb ? 1 : Math.sign(ea[i]!.value - eb[i]!.value))) as [number, number, number];
  let pts = 0;
  chi.forEach((w, i) => { if (w > 0) pts += chiWeight(i, ea![i]!.cat); else if (w < 0) pts -= chiWeight(i, eb![i]!.cat); });
  r.sap = chi.every((w) => w === 1) || chi.every((w) => w === -1);
  r.chi = chi;
  r.points = r.sap ? pts * 2 : pts;
  return r;
}

// ---------- engine ----------

export interface PlayerReveal { rows: Rows | null; foul: boolean; forfeit: boolean; instant: InstantKind | null }
export interface RoundResult {
  round: number;
  players: Record<string, PlayerReveal>;
  pairs: PairResult[];
  delta: Record<string, number>;
}

export interface MaubinhState {
  players: string[];
  left: string[];
  rounds: number;
  arrangeSeconds: number;
  revealSeconds: number;
  instantWin: boolean;
  round: number;
  phase: 'arrange' | 'reveal' | 'finished';
  deadline: number | null;
  hands: Record<string, string[]>;
  rows: Record<string, Rows | null>;
  instants: Record<string, { kind: InstantKind; rows: Rows | null } | null>;
  done: string[];
  totals: Record<string, number>;
  history: { round: number; delta: Record<string, number> }[];
  lastResult: RoundResult | null;
  finished: GameOutcome | null;
}

export interface MaubinhPublicState {
  players: string[];
  left: string[];
  rounds: number;
  round: number;
  phase: MaubinhState['phase'];
  deadline: number | null;
  instantWin: boolean;
  /** Who pressed "Xong" this round. */
  done: string[];
  totals: Record<string, number>;
  history: MaubinhState['history'];
  /** Last revealed round (stays visible while the next round is arranged). */
  lastResult: RoundResult | null;
  finished: GameOutcome | null;
}

export interface MaubinhPrivateState { hand: string[]; rows: Rows | null; done: boolean; instant: InstantKind | null }

const settingsSchema = z.object({
  rounds: z.number().int().min(1).max(20).default(5),
  arrangeSeconds: z.number().int().min(30).max(300).default(90),
  revealSeconds: z.number().int().min(3).max(60).default(10),
  instantWin: z.boolean().default(true),
});

const actionSchema = z.object({
  type: z.literal('arrange'),
  rows: z.array(z.array(z.string().max(2)).max(13)).length(3),
  done: z.boolean().default(false),
});

function deal(s: MaubinhState, now: number, rng: { int(n: number): number }): MaubinhState {
  const deck = shuffle(DECK, rng);
  const hands: MaubinhState['hands'] = {}, rows: MaubinhState['rows'] = {}, instants: MaubinhState['instants'] = {};
  s.players.forEach((p, i) => {
    hands[p] = sortCards(deck.slice(i * 13, i * 13 + 13));
    rows[p] = null;
    instants[p] = s.instantWin && !s.left.includes(p) ? findInstant(hands[p]) : null;
  });
  return { ...s, round: s.round + 1, phase: 'arrange', hands, rows, instants, done: [], deadline: now + s.arrangeSeconds * 1000 };
}

const active = (s: MaubinhState) => s.players.filter((p) => !s.left.includes(p));

function finalOutcome(s: MaubinhState): GameOutcome {
  const cands = active(s);
  const scores = { ...s.totals };
  if (cands.length === 1) return { status: 'WIN', winnerIds: cands, scores, reason: 'left' };
  if (cands.length === 0) return { status: 'DRAW', winnerIds: [], scores, reason: 'left' };
  const max = Math.max(...cands.map((p) => s.totals[p]!));
  const top = cands.filter((p) => s.totals[p] === max);
  return top.length === cands.length
    ? { status: 'DRAW', winnerIds: [], scores, reason: 'rounds_complete' }
    : { status: 'WIN', winnerIds: top, scores, reason: 'rounds_complete' };
}

const finish = (s: MaubinhState): MaubinhState => ({ ...s, phase: 'finished', deadline: null, finished: finalOutcome(s) });

/** Score the round (missing arrangements must already be filled) and move to reveal or finish. */
function reveal(s: MaubinhState, now: number): MaubinhState {
  const players: RoundResult['players'] = {};
  const seats: Record<string, Seat> = {};
  for (const p of s.players) {
    const forfeit = s.left.includes(p);
    const arr = forfeit ? null : (s.rows[p] ?? null);
    const inst = forfeit ? null : (s.instants[p] ?? null);
    const foul = !arr || isFoul(arr);
    seats[p] = { rows: arr, foul, instant: inst?.kind ?? null };
    players[p] = { rows: inst?.rows ?? arr, foul: !inst && foul, forfeit, instant: inst?.kind ?? null };
  }
  const pairs: PairResult[] = [];
  const delta: Record<string, number> = Object.fromEntries(s.players.map((p) => [p, 0]));
  for (let i = 0; i < s.players.length; i++)
    for (let j = i + 1; j < s.players.length; j++) {
      const a = s.players[i]!, b = s.players[j]!;
      const r = scorePair(a, seats[a]!, b, seats[b]!);
      pairs.push(r);
      delta[a]! += r.points;
      delta[b]! -= r.points;
    }
  const totals = Object.fromEntries(s.players.map((p) => [p, s.totals[p]! + delta[p]!]));
  const next: MaubinhState = {
    ...s,
    totals,
    history: [...s.history, { round: s.round, delta }],
    lastResult: { round: s.round, players, pairs, delta },
    phase: 'reveal',
    deadline: now + s.revealSeconds * 1000,
  };
  return s.round >= s.rounds ? finish(next) : next;
}

const allDone = (s: MaubinhState) => active(s).every((p) => s.done.includes(p));

function err(code: string, message: string) {
  return { ok: false as const, code, message };
}

export const maubinh: GameEngine<MaubinhState, MaubinhPublicState, MaubinhPrivateState> = {
  meta: { code: 'maubinh', name: 'Mậu binh', minPlayers: 2, maxPlayers: 4, rulesVersion: '1.0.0' },

  parseSettings(raw) {
    return settingsSchema.parse(raw ?? {});
  },

  createInitialState({ playerIds, settings }, ctx) {
    if (playerIds.length < 2 || playerIds.length > 4) throw new Error('maubinh: cần 2–4 người chơi');
    const st = settingsSchema.parse(settings);
    const s: MaubinhState = {
      players: [...playerIds],
      left: [],
      ...st,
      round: 0,
      phase: 'arrange',
      deadline: null,
      hands: {},
      rows: {},
      instants: {},
      done: [],
      totals: Object.fromEntries(playerIds.map((p) => [p, 0])),
      history: [],
      lastResult: null,
      finished: null,
    };
    return deal(s, ctx.now, ctx.rng);
  },

  validateAction(state, playerId, action) {
    const parsed = actionSchema.safeParse(action);
    if (!parsed.success) return err('BAD_ACTION', 'Hành động không hợp lệ');
    if (!state.players.includes(playerId)) return err('NOT_A_PLAYER', 'Bạn không phải người chơi trong ván này');
    if (state.finished) return err('GAME_OVER', 'Ván đã kết thúc');
    if (state.left.includes(playerId)) return err('PLAYER_LEFT', 'Bạn đã rời ván');
    if (state.phase !== 'arrange') return err('NOT_ARRANGE_PHASE', 'Chưa đến lúc xếp bài');
    const rows = parsed.data.rows;
    if (rows[0]!.length !== 5 || rows[1]!.length !== 5 || rows[2]!.length !== 3)
      return err('BAD_ROWS', 'Chi 1 và chi 2 cần 5 lá, chi 3 cần 3 lá');
    const flat = rows.flat();
    const hand = new Set(state.hands[playerId]);
    if (new Set(flat).size !== 13 || !flat.every((c) => hand.has(c))) return err('NOT_YOUR_CARDS', 'Bài xếp không khớp với bài của bạn');
    return { ok: true };
  },

  applyAction(state, playerId, action, ctx) {
    const a = actionSchema.parse(action);
    const done = state.done.filter((p) => p !== playerId);
    if (a.done) done.push(playerId);
    const next: MaubinhState = { ...state, rows: { ...state.rows, [playerId]: a.rows as Rows }, done };
    return allDone(next) ? reveal(next, ctx.now) : next;
  },

  getPublicState(s) {
    return {
      players: s.players, left: s.left, rounds: s.rounds, round: s.round, phase: s.phase, deadline: s.deadline,
      instantWin: s.instantWin, done: s.done, totals: s.totals, history: s.history, lastResult: s.lastResult, finished: s.finished,
    };
  },

  getPrivateState(s, playerId) {
    if (!s.players.includes(playerId)) return null;
    return { hand: s.hands[playerId] ?? [], rows: s.rows[playerId] ?? null, done: s.done.includes(playerId), instant: s.instants[playerId]?.kind ?? null };
  },

  checkOutcome: (s) => s.finished,
  nextDeadline: (s) => s.deadline,

  onTimeout(state, ctx) {
    if (state.finished || state.deadline === null || ctx.now < state.deadline) return state;
    if (state.phase === 'reveal') return deal(state, ctx.now, ctx.rng);
    const rows = { ...state.rows };
    for (const p of active(state)) {
      if (state.done.includes(p)) continue;
      const cur = rows[p];
      if (!cur || isFoul(cur)) rows[p] = autoArrange(state.hands[p]!);
    }
    return reveal({ ...state, rows, done: active(state) }, ctx.now);
  },

  onPlayerLeave(state, playerId, ctx) {
    if (state.finished || !state.players.includes(playerId) || state.left.includes(playerId)) return state;
    const s: MaubinhState = { ...state, left: [...state.left, playerId], done: state.done.filter((p) => p !== playerId) };
    if (active(s).length <= 1) return finish(s);
    return s.phase === 'arrange' && allDone(s) ? reveal(s, ctx.now) : s;
  },
};
