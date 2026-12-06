/**
 * UNO engine, rules version 1.0.0 (frozen MVP rules in docs/IMPLEMENTATION.md).
 *
 * - 108 cards. Card ids are stable strings `<color>-<value>-<copy>`: colors r/y/g/b (w = wild),
 *   values 0-9, skip, rev, d2, wild, wd4. e.g. `r-7-1`, `w-wd4-0`.
 * - Deal 7 each. First card is flipped; a Wild Draw Four goes back under the pile and another is flipped.
 *   The first card's effect is applied as if the last seat (the "dealer") had played it, so normally seat 0 starts:
 *   Skip -> seat 0 skipped; Reverse -> direction flips (2 players: acts as Skip); Draw Two -> seat 0 draws 2 and is
 *   skipped; Wild -> no colour yet, any card may be played on it.
 * - Match colour or value; Wild / Wild Draw Four always playable and need `color`. No stacking, no challenge.
 * - `draw` is allowed even with a playable card. Draw 1: if it is playable the player may `play` it (only it) or
 *   `pass`; otherwise the turn passes automatically. Empty pile: reshuffle the discard except the top card;
 *   if still empty the draw is skipped and the turn passes.
 * - UNO: playing down to 1 card without `uno:true` makes the player catchable. Any other player may
 *   `catch {targetId}` until the next play/draw/pass/timeout -> target draws 2.
 * - Game ends when a hand is empty. Score of the winner = points left in other hands
 *   (number = face value, Skip/Reverse/Draw Two = 20, Wild/Wild Draw Four = 50); others score 0.
 * - Turn clock `turnSeconds` (0 = off, else 15-90): on timeout auto-draw (if not drawn yet) then pass.
 * - Leave: removed from turn order, cards go to the bottom of the draw pile; last remaining player wins.
 */
import { z } from 'zod';
import type { EngineCtx, GameEngine, GameOutcome, ValidationResult } from '../../engine';
import { shuffle, type Rng } from '../../rng';

export type Color = 'r' | 'y' | 'g' | 'b';
export const COLORS: Color[] = ['r', 'y', 'g', 'b'];
const ACTIONS = ['skip', 'rev', 'd2'] as const;

export interface UnoEvent {
  kind: 'start' | 'play' | 'draw' | 'pass' | 'catch' | 'timeout' | 'leave' | 'win';
  by?: string;
  card?: string;
  color?: Color;
  target?: string;
  count?: number;
}

export interface UnoState {
  players: string[]; // turn order of players still in the game
  hands: Record<string, string[]>;
  drawPile: string[]; // top of pile = last element
  discard: string[]; // top = last element
  color: Color | null; // null = any colour (first card was a Wild)
  turn: number; // index into players
  dir: 1 | -1;
  hasDrawn: boolean; // current player drew a playable card and must play it or pass
  drawnCardId: string | null;
  unoVulnerable: string[];
  turnSeconds: number;
  deadline: number | null;
  lastEvent: UnoEvent;
  outcome: GameOutcome | null;
}

export interface UnoPublicState {
  players: { id: string; handCount: number }[];
  top: string;
  color: Color | null;
  turn: string | null;
  direction: 1 | -1;
  drawCount: number;
  mayPlayDrawn: boolean;
  unoVulnerable: string[];
  lastEvent: UnoEvent;
  deadline: number | null;
  finished: boolean;
}

export interface UnoPrivateState {
  hand: string[];
  /** Cards I may play right now (empty when it is not my turn). */
  playable: string[];
  /** When I just drew a playable card: its id. */
  drawnCardId: string | null;
}

export function parseCard(id: string): { color: Color | 'w'; value: string } {
  const [color, value] = id.split('-') as [Color | 'w', string];
  return { color, value };
}

export function cardPoints(id: string): number {
  const { value } = parseCard(id);
  if (value === 'wild' || value === 'wd4') return 50;
  if ((ACTIONS as readonly string[]).includes(value)) return 20;
  return Number(value);
}

export function buildDeck(): string[] {
  const deck: string[] = [];
  for (const c of COLORS) {
    deck.push(`${c}-0-0`);
    for (const v of ['1', '2', '3', '4', '5', '6', '7', '8', '9', ...ACTIONS]) deck.push(`${c}-${v}-0`, `${c}-${v}-1`);
  }
  for (let k = 0; k < 4; k++) deck.push(`w-wild-${k}`, `w-wd4-${k}`);
  return deck;
}

const isWild = (id: string) => parseCard(id).color === 'w';

export function isPlayable(card: string, top: string, color: Color | null): boolean {
  if (isWild(card) || color === null) return true;
  const c = parseCard(card);
  return c.color === color || c.value === parseCard(top).value;
}

const settingsSchema = z.object({
  turnSeconds: z
    .number()
    .int()
    .refine((n) => n === 0 || (n >= 15 && n <= 90), 'turnSeconds phải là 0 hoặc 15–90')
    .default(0),
});

const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('play'), cardId: z.string().max(16), color: z.enum(['r', 'y', 'g', 'b']).optional(), uno: z.boolean().optional() }),
  z.object({ type: z.literal('draw') }),
  z.object({ type: z.literal('pass') }),
  z.object({ type: z.literal('catch'), targetId: z.string().max(64) }),
]);
type UnoAction = z.infer<typeof actionSchema>;

const bad = (code: string, message: string): ValidationResult => ({ ok: false, code, message });
const top = (s: UnoState) => s.discard[s.discard.length - 1]!;
const current = (s: UnoState) => s.players[s.turn]!;
const offset = (s: UnoState, steps: number) => (((s.turn + s.dir * steps) % s.players.length) + s.players.length) % s.players.length;

/** Draws up to n cards into pid's hand, reshuffling the discard when needed. Returns how many were drawn. */
function drawCards(s: UnoState, pid: string, n: number, rng: Rng): number {
  let got = 0;
  for (; got < n; got++) {
    if (s.drawPile.length === 0) {
      const t = s.discard.pop()!;
      s.drawPile = shuffle(s.discard, rng);
      s.discard = [t];
      if (s.drawPile.length === 0) break;
    }
    s.hands[pid]!.push(s.drawPile.pop()!);
  }
  return got;
}

function startTurn(s: UnoState, steps: number, now: number) {
  s.turn = offset(s, steps);
  s.hasDrawn = false;
  s.drawnCardId = null;
  s.deadline = s.turnSeconds > 0 ? now + s.turnSeconds * 1000 : null;
}

/** Applies a card's effect (it is already on the discard pile) as if played by the current player, and moves the turn. */
function applyEffect(s: UnoState, card: string, chosen: Color | null, ctx: EngineCtx) {
  const { color, value } = parseCard(card);
  s.color = color === 'w' ? chosen : color;
  if (value === 'skip' || (value === 'rev' && s.players.length === 2)) return startTurn(s, 2, ctx.now);
  if (value === 'rev') {
    s.dir = s.dir === 1 ? -1 : 1;
    return startTurn(s, 1, ctx.now);
  }
  if (value === 'd2' || value === 'wd4') {
    drawCards(s, s.players[offset(s, 1)]!, value === 'd2' ? 2 : 4, ctx.rng);
    return startTurn(s, 2, ctx.now);
  }
  startTurn(s, 1, ctx.now);
}

function finish(s: UnoState, winner: string, reason: string) {
  let pts = 0;
  for (const p of s.players) if (p !== winner) pts += s.hands[p]!.reduce((a, c) => a + cardPoints(c), 0);
  const scores: Record<string, number> = {};
  for (const p of s.players) scores[p] = p === winner ? pts : 0;
  s.outcome = { status: 'WIN', winnerIds: [winner], scores, reason };
  s.deadline = null;
  s.unoVulnerable = [];
  s.hasDrawn = false;
  s.drawnCardId = null;
}

function drawAndMaybePass(s: UnoState, pid: string, ctx: EngineCtx) {
  const got = drawCards(s, pid, 1, ctx.rng);
  s.lastEvent = { kind: 'draw', by: pid, count: got };
  const card = got ? s.hands[pid]![s.hands[pid]!.length - 1]! : null;
  if (card && isPlayable(card, top(s), s.color)) {
    s.hasDrawn = true;
    s.drawnCardId = card;
  } else startTurn(s, 1, ctx.now);
}

export const uno: GameEngine<UnoState, UnoPublicState, UnoPrivateState> = {
  meta: { code: 'uno', name: 'UNO', minPlayers: 2, maxPlayers: 10, rulesVersion: '1.0.0' },

  parseSettings(raw) {
    return settingsSchema.parse(raw ?? {});
  },

  createInitialState({ playerIds, settings }, ctx) {
    const { turnSeconds } = settingsSchema.parse(settings ?? {});
    const deck = shuffle(buildDeck(), ctx.rng);
    const hands: Record<string, string[]> = {};
    for (const p of playerIds) hands[p] = deck.splice(deck.length - 7, 7);
    let first = deck.pop()!;
    while (parseCard(first).value === 'wd4') {
      deck.unshift(first);
      first = deck.pop()!;
    }
    const s: UnoState = {
      players: [...playerIds], hands, drawPile: deck, discard: [first], color: null,
      turn: playerIds.length - 1, dir: 1, hasDrawn: false, drawnCardId: null, unoVulnerable: [],
      turnSeconds, deadline: null, lastEvent: { kind: 'start', card: first }, outcome: null,
    };
    applyEffect(s, first, null, ctx);
    return s;
  },

  validateAction(s, pid, raw) {
    const parsed = actionSchema.safeParse(raw);
    if (!parsed.success) return bad('BAD_ACTION', 'Hành động không hợp lệ');
    const a: UnoAction = parsed.data;
    if (s.outcome) return bad('GAME_OVER', 'Ván đã kết thúc');
    if (!s.players.includes(pid)) return bad('NOT_IN_GAME', 'Bạn không ở trong ván này');
    if (a.type === 'catch') {
      if (a.targetId === pid || !s.unoVulnerable.includes(a.targetId)) return bad('CANNOT_CATCH', 'Không thể bắt UNO người này');
      return { ok: true };
    }
    if (current(s) !== pid) return bad('NOT_YOUR_TURN', 'Chưa đến lượt bạn');
    if (a.type === 'draw') return s.hasDrawn ? bad('MUST_PLAY_OR_PASS', 'Bạn đã rút bài: hãy đánh lá vừa rút hoặc bỏ lượt') : { ok: true };
    if (a.type === 'pass') return s.hasDrawn ? { ok: true } : bad('CANNOT_PASS', 'Phải rút bài trước khi bỏ lượt');
    if (!s.hands[pid]!.includes(a.cardId)) return bad('CARD_NOT_IN_HAND', 'Bạn không có lá bài này');
    if (s.hasDrawn && a.cardId !== s.drawnCardId) return bad('MUST_PLAY_OR_PASS', 'Chỉ được đánh lá vừa rút hoặc bỏ lượt');
    if (!isPlayable(a.cardId, top(s), s.color)) return bad('CARD_NOT_PLAYABLE', 'Lá bài không hợp màu hoặc số');
    if (isWild(a.cardId) && !a.color) return bad('COLOR_REQUIRED', 'Hãy chọn màu cho lá Đổi màu');
    return { ok: true };
  },

  applyAction(state, pid, raw, ctx) {
    const s = structuredClone(state);
    const a = actionSchema.parse(raw);
    if (a.type === 'catch') {
      s.unoVulnerable = s.unoVulnerable.filter((p) => p !== a.targetId);
      drawCards(s, a.targetId, 2, ctx.rng);
      s.lastEvent = { kind: 'catch', by: pid, target: a.targetId, count: 2 };
      return s;
    }
    s.unoVulnerable = []; // the next player acted: catch window closed
    if (a.type === 'draw') drawAndMaybePass(s, pid, ctx);
    else if (a.type === 'pass') {
      s.lastEvent = { kind: 'pass', by: pid };
      startTurn(s, 1, ctx.now);
    } else {
      const hand = s.hands[pid]!;
      hand.splice(hand.indexOf(a.cardId), 1);
      s.discard.push(a.cardId);
      s.lastEvent = { kind: 'play', by: pid, card: a.cardId, ...(a.color && isWild(a.cardId) ? { color: a.color } : {}) };
      if (hand.length === 0) {
        s.color = isWild(a.cardId) ? a.color! : (parseCard(a.cardId).color as Color);
        finish(s, pid, 'Hết bài');
        return s;
      }
      if (hand.length === 1 && !a.uno) s.unoVulnerable = [pid];
      applyEffect(s, a.cardId, a.color ?? null, ctx);
    }
    return s;
  },

  getPublicState(s) {
    return {
      players: s.players.map((id) => ({ id, handCount: s.hands[id]!.length })),
      top: top(s),
      color: s.color,
      turn: s.outcome ? null : current(s),
      direction: s.dir,
      drawCount: s.drawPile.length,
      mayPlayDrawn: s.hasDrawn,
      unoVulnerable: s.unoVulnerable,
      lastEvent: s.lastEvent,
      deadline: s.deadline,
      finished: !!s.outcome,
    };
  },

  getPrivateState(s, pid) {
    const hand = s.hands[pid];
    if (!hand || !s.players.includes(pid)) return null;
    const myTurn = !s.outcome && current(s) === pid;
    const playable = !myTurn ? [] : s.hasDrawn ? [s.drawnCardId!] : hand.filter((c) => isPlayable(c, top(s), s.color));
    return { hand: [...hand], playable, drawnCardId: myTurn ? s.drawnCardId : null };
  },

  checkOutcome: (s) => s.outcome,

  nextDeadline: (s) => (s.outcome ? null : s.deadline),

  onTimeout(state, ctx) {
    if (state.outcome || state.deadline === null || ctx.now < state.deadline) return state;
    const s = structuredClone(state);
    const pid = current(s);
    s.unoVulnerable = [];
    if (!s.hasDrawn) drawCards(s, pid, 1, ctx.rng);
    s.lastEvent = { kind: 'timeout', by: pid };
    startTurn(s, 1, ctx.now);
    return s;
  },

  onPlayerLeave(state, pid, ctx) {
    const i = state.players.indexOf(pid);
    if (i < 0 || state.outcome) return state;
    const s = structuredClone(state);
    s.drawPile.unshift(...s.hands[pid]!);
    s.hands[pid] = [];
    s.players.splice(i, 1);
    s.unoVulnerable = s.unoVulnerable.filter((p) => p !== pid);
    s.lastEvent = { kind: 'leave', by: pid };
    if (s.players.length === 1) {
      s.turn = 0;
      finish(s, s.players[0]!, 'Đối thủ rời ván');
      return s;
    }
    if (i < s.turn) s.turn--;
    else if (i === s.turn) {
      // the seat after the leaver is now at index i (dir 1) or i-1 (dir -1)
      s.turn = s.dir === 1 ? i % s.players.length : i;
      startTurn(s, s.dir === 1 ? 0 : 1, ctx.now);
    }
    return s;
  },
};
