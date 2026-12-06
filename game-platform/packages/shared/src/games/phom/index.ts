/**
 * Phỏm (Tá lả), rules v1.0.0. Common Northern variant, written from the public rules. Choices:
 * - 52 cards, ids `<rank><suit>`: rank 1 (A) .. 13 (K), suit s ♠ / c ♣ / d ♦ / h ♥ (e.g. `1s`, `13h`). A is low only
 *   (Q-K-A is not a run). Card points = rank.
 * - 2–4 players. Seat 0 is the dealer: 10 cards, others 9. Rest is the face-down deck (top = last element).
 * - Phỏm = 3+ cards of the same rank, or 3+ consecutive ranks of one suit.
 * - Turn: `eat` (ăn) the card the previous player just discarded, only if it makes a phỏm with your cards, or `draw`
 *   (bốc); then `discard` (đánh). The dealer opens with a discard and does not take on the first turn.
 *   Eaten cards are locked: they cannot be discarded and must end up in a laid phỏm, at most one eaten card per phỏm.
 *   A discard that would make that impossible is refused.
 * - Eating a card that was its discarder's 4th (last) discard is "ăn chốt": counted and shown publicly
 *   (no chip system here, so it has no scoring effect).
 * - Each player discards 4 times. On their 4th turn, after taking, the player must `lay` (hạ) their phỏm (may lay
 *   none: then they are móm), may `send` (gửi) cards onto phỏm already laid by others (not when móm), then discards
 *   the last card and is done. Game ends when everyone is done.
 * - Score = sum of ranks left in hand. Ranking: non-móm by points ascending (tie: who laid first), then móm players
 *   (by points), then leavers. winnerIds = [rank 1]. outcome.scores = points.
 * - Ù: whenever a player has 10 cards (dealer at the deal, anyone right after taking) and all but at most one of them
 *   fit into disjoint phỏm, they win instantly (applied automatically). Others are ranked by their best arrangement.
 * - Not modelled: ù khan, đền, moving discards between rows after an eat, chip payments.
 * - Turn clock `turnSeconds` (0 = off, else 10–120, default 30), reset on every step. Timeout: draw if needed,
 *   lay the best arrangement on the last turn, then discard the highest-point card outside phỏm.
 * - Leave: the player is móm and ranked last; play continues; the game ends when one player remains.
 */
import { z } from 'zod';
import type { EngineCtx, GameEngine, GameOutcome, ValidationResult } from '../../engine';
import { shuffle } from '../../rng';

export const SUITS = ['s', 'c', 'd', 'h'] as const;
export type Suit = (typeof SUITS)[number];
export const ROUNDS = 4;

export const rankOf = (c: string) => Number(c.slice(0, -1));
export const suitOf = (c: string) => c.slice(-1) as Suit;
export const cardOrder = (a: string, b: string) => rankOf(a) - rankOf(b) || SUITS.indexOf(suitOf(a)) - SUITS.indexOf(suitOf(b));
export const handPoints = (cards: string[]) => cards.reduce((t, c) => t + rankOf(c), 0);

export function buildDeck(): string[] {
  const d: string[] = [];
  for (const s of SUITS) for (let r = 1; r <= 13; r++) d.push(`${r}${s}`);
  return d;
}

export function isPhom(cards: string[]): boolean {
  if (cards.length < 3 || new Set(cards).size !== cards.length) return false;
  if (cards.every((c) => rankOf(c) === rankOf(cards[0]!))) return true; // distinct ids => distinct suits
  if (!cards.every((c) => suitOf(c) === suitOf(cards[0]!))) return false;
  const rs = cards.map(rankOf).sort((a, b) => a - b);
  return rs.every((r, i) => i === 0 || r === rs[i - 1]! + 1);
}

/** Every phỏm that can be formed from `hand` (overlapping). */
function candidates(hand: string[]): string[][] {
  const out: string[][] = [];
  const sorted = [...hand].sort(cardOrder);
  for (let r = 1; r <= 13; r++) {
    const g = sorted.filter((c) => rankOf(c) === r);
    if (g.length >= 3) out.push(g);
    if (g.length === 4) for (let i = 0; i < 4; i++) out.push(g.filter((_, j) => j !== i));
  }
  for (const s of SUITS) {
    const g = sorted.filter((c) => suitOf(c) === s);
    for (let i = 0; i < g.length; i++)
      for (let j = i + 1; j < g.length && rankOf(g[j]!) === rankOf(g[j - 1]!) + 1; j++) if (j - i >= 2) out.push(g.slice(i, j + 1));
  }
  return out;
}

export interface Arrangement {
  groups: string[][];
  left: string[];
  points: number;
}

/**
 * Disjoint phỏm in `hand` minimizing leftover points (`by='points'`) or leftover count (`by='count'`), such that every
 * `locked` card is in a phỏm and no phỏm holds two locked cards. null when the locked cards cannot be placed.
 */
export function bestArrangement(hand: string[], locked: string[] = [], by: 'points' | 'count' = 'points'): Arrangement | null {
  const cands = candidates(hand).filter((g) => g.filter((c) => locked.includes(c)).length <= 1);
  const key = (a: Arrangement) => (by === 'points' ? [a.points, a.left.length] : [a.left.length, a.points]);
  let best = null as Arrangement | null;
  const chosen: string[][] = [];
  const used = new Set<string>();
  const rec = (i: number) => {
    if (locked.every((c) => used.has(c))) {
      const left = hand.filter((c) => !used.has(c)).sort(cardOrder);
      const a = { groups: chosen.map((g) => [...g]), left, points: handPoints(left) };
      const [k0, k1] = key(a), b = best && key(best);
      if (!b || k0! < b[0]! || (k0 === b[0] && k1! < b[1]!)) best = a;
    }
    for (let j = i; j < cands.length; j++) {
      const g = cands[j]!;
      if (g.some((c) => used.has(c))) continue;
      chosen.push(g);
      g.forEach((c) => used.add(c));
      rec(j + 1);
      chosen.pop();
      g.forEach((c) => used.delete(c));
    }
  };
  rec(0);
  return best;
}

type Phase = 'take' | 'discard' | 'lay' | 'send';

export interface PhomEvent {
  kind: 'start' | 'eat' | 'draw' | 'discard' | 'lay' | 'send' | 'timeout' | 'leave' | 'u' | 'end';
  by?: string;
  card?: string;
  target?: string;
  chot?: boolean;
}

export interface RankEntry {
  id: string;
  rank: number;
  points: number;
  mom: boolean;
  u: boolean;
  left: boolean;
}

export interface PhomState {
  players: string[]; // seat order, seat 0 = dealer
  hands: Record<string, string[]>;
  eaten: Record<string, string[]>; // public: every card the player ate (locked while in hand)
  discards: Record<string, string[]>;
  laid: Record<string, string[][] | null>; // null = not laid yet
  discardCount: Record<string, number>;
  chot: Record<string, number>;
  left: string[];
  done: string[];
  layOrder: string[];
  deck: string[];
  turn: string | null;
  phase: Phase;
  lastDiscard: { by: string; card: string; final: boolean } | null; // eatable by the player to move
  turnSeconds: number;
  deadline: number | null;
  event: PhomEvent;
  ranking: RankEntry[] | null;
  outcome: GameOutcome | null;
}

export interface PhomPublicPlayer {
  id: string;
  handCount: number;
  discards: string[];
  eaten: string[];
  laid: string[][] | null;
  discardCount: number;
  chot: number;
  left: boolean;
  done: boolean;
}

export interface PhomPublicState {
  players: PhomPublicPlayer[];
  turn: string | null;
  phase: Phase;
  deckCount: number;
  lastDiscard: { by: string; card: string; final: boolean } | null;
  rounds: number;
  event: PhomEvent;
  deadline: number | null;
  ranking: RankEntry[] | null;
  finished: boolean;
}

export interface PhomPrivateState {
  hand: string[]; // sorted
  locked: string[];
  /** Best arrangement of my hand (min points), for hints / the "Hạ phỏm" button. */
  suggestion: string[][];
  canEat: boolean;
  /** Legal gửi moves right now. */
  sendOptions: { card: string; targetId: string; group: number }[];
}

const settingsSchema = z.object({
  turnSeconds: z.union([z.literal(0), z.number().int().min(10).max(120)]).default(30),
});

const cardSchema = z.string().regex(/^(1[0-3]|[1-9])[scdh]$/);
const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('eat') }),
  z.object({ type: z.literal('draw') }),
  z.object({ type: z.literal('discard'), card: cardSchema }),
  z.object({ type: z.literal('lay'), groups: z.array(z.array(cardSchema).min(1).max(13)).max(4) }),
  z.object({ type: z.literal('send'), card: cardSchema, targetId: z.string().max(64), group: z.number().int().min(0).max(3) }),
]);

const bad = (code: string, message: string): ValidationResult => ({ ok: false, code, message });
const locked = (s: PhomState, p: string) => s.eaten[p]!.filter((c) => s.hands[p]!.includes(c));
const remove = (arr: string[], c: string) => arr.splice(arr.indexOf(c), 1);
const arm = (s: PhomState, now: number) => (s.deadline = s.turnSeconds ? now + s.turnSeconds * 1000 : null);
const isU = (hand: string[], lock: string[]) => hand.length >= 10 && (bestArrangement(hand, lock, 'count')?.left.length ?? 99) <= 1;

function finish(s: PhomState, reason: 'u' | 'points' | 'last_standing', u?: string) {
  const entries = s.players.map((id) => {
    const left = s.left.includes(id);
    const hand = s.hands[id]!;
    const laid = s.laid[id];
    let points: number, mom: boolean;
    if (laid) [points, mom] = [handPoints(hand), laid.length === 0];
    else {
      const b = bestArrangement(hand, locked(s, id));
      [points, mom] = [b?.points ?? handPoints(hand), !b || b.groups.length === 0];
    }
    if (id === u) [points, mom] = [0, false];
    return { id, rank: 0, points, mom: left || mom, u: id === u, left };
  });
  const tier = (e: RankEntry) => (e.u ? 0 : e.left ? 3 : e.mom ? 2 : 1);
  const order = (id: string) => (s.layOrder.includes(id) ? s.layOrder.indexOf(id) : 99);
  entries.sort((a, b) => tier(a) - tier(b) || a.points - b.points || order(a.id) - order(b.id) || s.players.indexOf(a.id) - s.players.indexOf(b.id));
  entries.forEach((e, i) => (e.rank = i + 1));
  s.ranking = entries;
  s.outcome = { status: 'WIN', winnerIds: [entries[0]!.id], scores: Object.fromEntries(entries.map((e) => [e.id, e.points])), reason };
  s.turn = null;
  s.deadline = null;
  s.lastDiscard = null;
  if (reason === 'u') s.event = { kind: 'u', by: u };
  else if (reason === 'points') s.event = { kind: 'end' };
}

function advance(s: PhomState, now: number) {
  const n = s.players.length;
  const from = s.players.indexOf(s.turn!);
  for (let k = 1; k <= n; k++) {
    const p = s.players[(from + k) % n]!;
    if (!s.left.includes(p) && !s.done.includes(p)) {
      s.turn = p;
      s.phase = 'take';
      arm(s, now);
      return;
    }
  }
  finish(s, 'points');
}

function afterTake(s: PhomState, p: string, now: number) {
  if (isU(s.hands[p]!, locked(s, p))) return finish(s, 'u', p);
  s.phase = s.discardCount[p] === ROUNDS - 1 ? 'lay' : 'discard';
  arm(s, now);
}

function draw(s: PhomState, p: string, now: number) {
  const c = s.deck.pop(); // shortcut: an empty deck (cannot happen with 4 rounds x 4 players) just skips the take
  if (c) s.hands[p]!.push(c);
  s.lastDiscard = null;
  s.event = { kind: 'draw', by: p };
  afterTake(s, p, now);
}

function discard(s: PhomState, p: string, card: string, now: number) {
  remove(s.hands[p]!, card);
  s.discards[p]!.push(card);
  const count = ++s.discardCount[p]!;
  s.lastDiscard = { by: p, card, final: count === ROUNDS };
  s.event = { kind: 'discard', by: p, card };
  if (s.phase === 'send') s.done.push(p);
  advance(s, now);
}

function lay(s: PhomState, p: string, groups: string[][], now: number) {
  for (const g of groups) for (const c of g) remove(s.hands[p]!, c);
  s.laid[p] = groups.map((g) => [...g].sort(cardOrder));
  s.layOrder.push(p);
  s.phase = 'send';
  s.event = { kind: 'lay', by: p };
  arm(s, now);
}

/** Highest-point card outside the best arrangement (what the timeout discards). */
export function autoDiscard(hand: string[], lock: string[]): string {
  const b = bestArrangement(hand, lock);
  const pool = b?.left.length ? b.left : hand.filter((c) => !lock.includes(c));
  return [...pool].sort(cardOrder).at(-1)!;
}

function canEat(s: PhomState, p: string): boolean {
  if (!s.lastDiscard || s.lastDiscard.by === p) return false;
  const c = s.lastDiscard.card;
  return bestArrangement([...s.hands[p]!, c], [...locked(s, p), c]) !== null;
}

function sendOptions(s: PhomState, p: string) {
  const out: PhomPrivateState['sendOptions'] = [];
  if (s.turn !== p || s.phase !== 'send' || !s.laid[p]?.length || s.hands[p]!.length < 2) return out;
  for (const card of [...s.hands[p]!].sort(cardOrder))
    for (const t of s.players)
      if (t !== p) s.laid[t]?.forEach((g, group) => isPhom([...g, card]) && out.push({ card, targetId: t, group }));
  return out;
}

export const phom: GameEngine<PhomState, PhomPublicState, PhomPrivateState> = {
  meta: { code: 'phom', name: 'Phỏm', minPlayers: 2, maxPlayers: 4, rulesVersion: '1.0.0' },

  parseSettings(raw) {
    return settingsSchema.parse(raw ?? {});
  },

  createInitialState({ playerIds, settings }, ctx) {
    if (playerIds.length < 2 || playerIds.length > 4) throw new Error('phom: cần 2–4 người chơi');
    const { turnSeconds } = settingsSchema.parse(settings ?? {});
    const deck = shuffle(buildDeck(), ctx.rng);
    const per = <T>(f: (p: string, i: number) => T) => Object.fromEntries(playerIds.map((p, i) => [p, f(p, i)]));
    const s: PhomState = {
      players: [...playerIds],
      hands: per((_, i) => deck.splice(deck.length - (i === 0 ? 10 : 9))),
      eaten: per(() => []),
      discards: per(() => []),
      laid: per(() => null),
      discardCount: per(() => 0),
      chot: per(() => 0),
      left: [],
      done: [],
      layOrder: [],
      deck,
      turn: playerIds[0]!,
      phase: 'discard',
      lastDiscard: null,
      turnSeconds,
      deadline: null,
      event: { kind: 'start' },
      ranking: null,
      outcome: null,
    };
    arm(s, ctx.now);
    if (isU(s.hands[s.turn!]!, [])) finish(s, 'u', s.turn!);
    return s;
  },

  validateAction(s, p, raw) {
    const parsed = actionSchema.safeParse(raw);
    if (!parsed.success) return bad('BAD_ACTION', 'Hành động không hợp lệ');
    const a = parsed.data;
    if (s.outcome) return bad('GAME_OVER', 'Ván đã kết thúc');
    if (!s.players.includes(p) || s.left.includes(p)) return bad('NOT_IN_GAME', 'Bạn không ở trong ván này');
    if (s.turn !== p) return bad('NOT_YOUR_TURN', 'Chưa đến lượt bạn');
    const hand = s.hands[p]!;
    const lock = locked(s, p);
    switch (a.type) {
      case 'eat':
      case 'draw':
        if (s.phase !== 'take') return bad('ALREADY_TOOK', 'Bạn đã ăn hoặc bốc bài lượt này');
        if (a.type === 'draw') return { ok: true };
        if (!s.lastDiscard) return bad('NOTHING_TO_EAT', 'Không có lá nào để ăn');
        return canEat(s, p) ? { ok: true } : bad('CANNOT_EAT', 'Lá này không tạo thành phỏm với bài của bạn');
      case 'discard': {
        if (s.phase === 'take') return bad('MUST_TAKE', 'Phải ăn hoặc bốc bài trước khi đánh');
        if (s.phase === 'lay') return bad('MUST_LAY', 'Phải hạ phỏm trước khi đánh lá cuối');
        if (!hand.includes(a.card)) return bad('CARD_NOT_IN_HAND', 'Bạn không có lá bài này');
        if (lock.includes(a.card)) return bad('CARD_LOCKED', 'Không được đánh lá đã ăn');
        const rest = hand.filter((c) => c !== a.card);
        if (!bestArrangement(rest, lock)) return bad('BREAKS_PHOM', 'Đánh lá này sẽ phá phỏm chứa lá đã ăn');
        return { ok: true };
      }
      case 'lay': {
        if (s.phase !== 'lay') return bad('NOT_LAY_PHASE', 'Chưa đến lúc hạ phỏm');
        const all = a.groups.flat();
        if (new Set(all).size !== all.length || !all.every((c) => hand.includes(c))) return bad('BAD_GROUPS', 'Các phỏm phải gồm những lá khác nhau trên tay bạn');
        if (!a.groups.every(isPhom)) return bad('NOT_A_PHOM', 'Có nhóm không phải là phỏm');
        if (a.groups.some((g) => g.filter((c) => lock.includes(c)).length > 1)) return bad('TWO_EATEN', 'Một phỏm không được chứa hai lá đã ăn');
        if (!lock.every((c) => all.includes(c))) return bad('EATEN_NOT_LAID', 'Phải hạ hết các lá đã ăn');
        if (all.length >= hand.length) return bad('LAST_CARD', 'Phải giữ lại một lá để đánh');
        return { ok: true };
      }
      case 'send': {
        if (s.phase !== 'send') return bad('NOT_SEND_PHASE', 'Chỉ được gửi sau khi hạ phỏm');
        if (!s.laid[p]?.length) return bad('MOM_CANNOT_SEND', 'Bị móm thì không được gửi bài');
        if (!hand.includes(a.card)) return bad('CARD_NOT_IN_HAND', 'Bạn không có lá bài này');
        if (hand.length < 2) return bad('LAST_CARD', 'Phải giữ lại một lá để đánh');
        const g = a.targetId === p ? undefined : s.laid[a.targetId]?.[a.group];
        if (!g) return bad('BAD_TARGET', 'Không tìm thấy phỏm để gửi');
        return isPhom([...g, a.card]) ? { ok: true } : bad('CANNOT_SEND', 'Lá này không gửi được vào phỏm đó');
      }
    }
  },

  applyAction(state, p, raw, ctx) {
    const s = structuredClone(state);
    const a = actionSchema.parse(raw);
    if (a.type === 'draw') draw(s, p, ctx.now);
    else if (a.type === 'eat') {
      const { by, card, final } = s.lastDiscard!;
      s.discards[by]!.pop();
      s.hands[p]!.push(card);
      s.eaten[p]!.push(card);
      if (final) s.chot[p]!++;
      s.lastDiscard = null;
      s.event = { kind: 'eat', by: p, card, target: by, chot: final };
      afterTake(s, p, ctx.now);
    } else if (a.type === 'discard') discard(s, p, a.card, ctx.now);
    else if (a.type === 'lay') lay(s, p, a.groups, ctx.now);
    else {
      remove(s.hands[p]!, a.card);
      const g = s.laid[a.targetId]![a.group]!;
      g.push(a.card);
      g.sort(cardOrder);
      s.event = { kind: 'send', by: p, card: a.card, target: a.targetId };
      arm(s, ctx.now);
    }
    return s;
  },

  getPublicState: (s) => ({
    players: s.players.map((id) => ({
      id,
      handCount: s.hands[id]!.length,
      discards: s.discards[id]!,
      eaten: s.eaten[id]!,
      laid: s.laid[id] ?? null,
      discardCount: s.discardCount[id]!,
      chot: s.chot[id]!,
      left: s.left.includes(id),
      done: s.done.includes(id),
    })),
    turn: s.turn,
    phase: s.phase,
    deckCount: s.deck.length,
    lastDiscard: s.lastDiscard,
    rounds: ROUNDS,
    event: s.event,
    deadline: s.deadline,
    ranking: s.ranking,
    finished: !!s.outcome,
  }),

  getPrivateState(s, p) {
    if (!s.players.includes(p) || s.left.includes(p)) return null;
    const lock = locked(s, p);
    const myTake = !s.outcome && s.turn === p && s.phase === 'take';
    return {
      hand: [...s.hands[p]!].sort(cardOrder),
      locked: lock,
      suggestion: bestArrangement(s.hands[p]!, lock)?.groups ?? [],
      canEat: myTake && canEat(s, p),
      sendOptions: s.outcome ? [] : sendOptions(s, p),
    };
  },

  checkOutcome: (s) => s.outcome,
  nextDeadline: (s) => (s.outcome ? null : s.deadline),

  onTimeout(state, ctx: EngineCtx) {
    if (state.outcome || !state.turn || state.deadline === null || ctx.now < state.deadline) return state;
    const s = structuredClone(state);
    const p = s.turn!;
    if (s.phase === 'take') draw(s, p, ctx.now);
    if (s.outcome) return s;
    if (s.phase === 'lay') lay(s, p, bestArrangement(s.hands[p]!, locked(s, p))?.groups ?? [], ctx.now);
    const card = autoDiscard(s.hands[p]!, locked(s, p));
    discard(s, p, card, ctx.now);
    if (s.event.kind === 'discard') s.event = { kind: 'timeout', by: p, card };
    return s;
  },

  onPlayerLeave(state, p, ctx) {
    if (state.outcome || !state.players.includes(p) || state.left.includes(p)) return state;
    const s = structuredClone(state);
    s.left.push(p);
    s.event = { kind: 'leave', by: p };
    if (s.players.length - s.left.length <= 1) finish(s, 'last_standing');
    else if (s.turn === p) {
      s.lastDiscard = null; // the next player is no longer seated right after the discarder
      advance(s, ctx.now);
    }
    return s;
  },
};
