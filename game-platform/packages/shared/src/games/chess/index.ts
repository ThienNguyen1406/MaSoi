import { Chess, DEFAULT_POSITION } from 'chess.js';
import { z } from 'zod';
import type { EngineCtx, GameEngine, GameOutcome, ValidationResult } from '../../engine';

/**
 * Chess (rules frozen in docs/IMPLEMENTATION.md). Move legality and draw detection come from chess.js v1.4.0 (BSD-2-Clause).
 * - Seat 0 = white, seat 1 = black. White's clock starts at createInitialState.
 * - Clocks: settings.minutes (1–60, default 10) per side, settings.increment (0–30 s, default 0) added after each own move.
 *   A move arriving after the mover's time ran out is turned into a timeout (the DO alarm may fire late).
 * - Timeout: side to move loses, except DRAW when the opponent has insufficient mating material (lone king, or king + one minor).
 * - Game end: checkmate, stalemate, insufficient material, threefold repetition, 50-move rule, resign, timeout, agreed draw,
 *   forfeit (player left).
 * - Draw offers: offer_draw (if the opponent already offered, it is an agreement), accept_draw / decline_draw by the offeree.
 *   A move by the offeree declines; the offer survives the offerer's own move.
 * - Promotion must be sent explicitly (`promotion: 'q'|'r'|'b'|'n'`); a pawn move to the last rank without it is ILLEGAL_MOVE.
 * State keeps start FEN + SAN list and replays them per call (chess.js needs the history for threefold repetition).
 * Outcome reasons: checkmate | stalemate | insufficient_material | threefold_repetition | fifty_move_rule | resign | timeout
 * | agreed_draw | forfeit.
 */

export type Side = 'white' | 'black';
export interface ChessMove { from: string; to: string; promotion?: string }

export interface ChessState {
  white: string;
  black: string;
  startFen: string;
  moves: string[]; // SAN
  fen: string;
  lastMove: { from: string; to: string } | null;
  clocks: { white: number; black: number; turnStartedAt: number }; // remaining ms; turnStartedAt = when side to move started
  incrementMs: number;
  drawOffer: string | null; // playerId of the offerer
  result: GameOutcome | null;
}

export interface ChessPublicState {
  fen: string;
  turn: 'w' | 'b';
  turnPlayerId: string;
  players: { white: string; black: string };
  lastMove: { from: string; to: string } | null;
  check: boolean;
  history: string[];
  clocks: { white: number; black: number; turnStartedAt: number; running: boolean };
  drawOffer: string | null;
  result: GameOutcome | null;
}

const settingsSchema = z.object({
  minutes: z.number().int().min(1).max(60).default(10),
  increment: z.number().int().min(0).max(30).default(0),
});

const square = z.string().regex(/^[a-h][1-8]$/);
const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('move'), from: square, to: square, promotion: z.enum(['q', 'r', 'b', 'n']).optional() }),
  z.object({ type: z.literal('resign') }),
  z.object({ type: z.literal('offer_draw') }),
  z.object({ type: z.literal('accept_draw') }),
  z.object({ type: z.literal('decline_draw') }),
]);

const fail = (code: string, message: string): ValidationResult => ({ ok: false, code, message });

function replay(s: ChessState): Chess {
  const c = new Chess(s.startFen);
  for (const san of s.moves) c.move(san);
  return c;
}

const sideOf = (s: ChessState, id: string): Side | null => (id === s.white ? 'white' : id === s.black ? 'black' : null);
const toMove = (s: ChessState): Side => (new Chess(s.fen).turn() === 'w' ? 'white' : 'black');
const other = (side: Side): Side => (side === 'white' ? 'black' : 'white');
const idOf = (s: ChessState, side: Side) => s[side];

/** Can `side` still deliver mate? Lone king or king + one bishop/knight cannot. */
function canMate(c: Chess, side: Side): boolean {
  const color = side === 'white' ? 'w' : 'b';
  const pieces = c.board().flat().filter((p) => p && p.color === color && p.type !== 'k');
  return !(pieces.length === 0 || (pieces.length === 1 && (pieces[0]!.type === 'b' || pieces[0]!.type === 'n')));
}

/** Stop the running clock at `now` and record the result. */
function finish(s: ChessState, now: number, result: GameOutcome): ChessState {
  const side = toMove(s);
  const clocks = { ...s.clocks, [side]: Math.max(0, s.clocks[side] - (now - s.clocks.turnStartedAt)), turnStartedAt: now };
  return { ...s, clocks, drawOffer: null, result };
}

const win = (winner: string, reason: string): GameOutcome => ({ status: 'WIN', winnerIds: [winner], reason });
const draw = (reason: string): GameOutcome => ({ status: 'DRAW', winnerIds: [], reason });

function timeout(s: ChessState, now: number): ChessState {
  const loser = toMove(s);
  const opp = other(loser);
  const result = canMate(new Chess(s.fen), opp) ? win(idOf(s, opp), 'timeout') : draw('timeout');
  return { ...finish(s, now, result), clocks: { ...s.clocks, [loser]: 0, turnStartedAt: now } };
}

function deadline(s: ChessState): number | null {
  return s.result ? null : s.clocks.turnStartedAt + s.clocks[toMove(s)];
}

/** Legal moves for the side to move in `fen` (UI projection only; the server re-validates). */
export function legalMoves(fen: string): ChessMove[] {
  return new Chess(fen).moves({ verbose: true }).map((m) => ({ from: m.from, to: m.to, promotion: m.promotion }));
}

export const chess: GameEngine<ChessState, ChessPublicState, null> = {
  meta: { code: 'chess', name: 'Cờ vua', minPlayers: 2, maxPlayers: 2, rulesVersion: '1.0.0' },

  parseSettings(raw) {
    return settingsSchema.parse(raw ?? {});
  },

  createInitialState({ playerIds, settings }, ctx) {
    const { minutes, increment } = settingsSchema.parse(settings ?? {});
    const ms = minutes * 60_000;
    return {
      white: playerIds[0]!,
      black: playerIds[1]!,
      startFen: DEFAULT_POSITION,
      moves: [],
      fen: DEFAULT_POSITION,
      lastMove: null,
      clocks: { white: ms, black: ms, turnStartedAt: ctx.now },
      incrementMs: increment * 1000,
      drawOffer: null,
      result: null,
    };
  },

  validateAction(s, playerId, raw) {
    const me = sideOf(s, playerId);
    if (!me) return fail('NOT_A_PLAYER', 'Bạn không phải người chơi ván này');
    if (s.result) return fail('GAME_OVER', 'Ván đấu đã kết thúc');
    const parsed = actionSchema.safeParse(raw);
    if (!parsed.success) return fail('BAD_ACTION', 'Hành động không hợp lệ');
    const a = parsed.data;
    const opp = idOf(s, other(me));
    switch (a.type) {
      case 'move': {
        if (toMove(s) !== me) return fail('NOT_YOUR_TURN', 'Chưa đến lượt bạn');
        try {
          new Chess(s.fen).move({ from: a.from, to: a.to, promotion: a.promotion });
        } catch {
          return fail('ILLEGAL_MOVE', 'Nước đi không hợp lệ');
        }
        return { ok: true };
      }
      case 'offer_draw':
        if (s.drawOffer === playerId) return fail('BAD_ACTION', 'Bạn đã cầu hòa, hãy chờ đối thủ trả lời');
        return { ok: true };
      case 'accept_draw':
      case 'decline_draw':
        if (s.drawOffer !== opp) return fail('NO_DRAW_OFFER', 'Không có lời cầu hòa nào');
        return { ok: true };
      case 'resign':
        return { ok: true };
    }
  },

  applyAction(s, playerId, raw, ctx) {
    const a = actionSchema.parse(raw);
    const me = sideOf(s, playerId)!;
    switch (a.type) {
      case 'resign':
        return finish(s, ctx.now, win(idOf(s, other(me)), 'resign'));
      case 'accept_draw':
        return finish(s, ctx.now, draw('agreed_draw'));
      case 'decline_draw':
        return { ...s, drawOffer: null };
      case 'offer_draw':
        return s.drawOffer ? finish(s, ctx.now, draw('agreed_draw')) : { ...s, drawOffer: playerId };
      case 'move': {
        if (ctx.now >= deadline(s)!) return timeout(s, ctx.now);
        const c = replay(s);
        const m = c.move({ from: a.from, to: a.to, promotion: a.promotion });
        const left = s.clocks[me] - (ctx.now - s.clocks.turnStartedAt) + s.incrementMs;
        const next: ChessState = {
          ...s,
          moves: [...s.moves, m.san],
          fen: c.fen(),
          lastMove: { from: m.from, to: m.to },
          clocks: { ...s.clocks, [me]: left, turnStartedAt: ctx.now },
          drawOffer: s.drawOffer === playerId ? s.drawOffer : null,
        };
        const result = c.isCheckmate() ? win(playerId, 'checkmate')
          : c.isStalemate() ? draw('stalemate')
          : c.isInsufficientMaterial() ? draw('insufficient_material')
          : c.isThreefoldRepetition() ? draw('threefold_repetition')
          : c.isDrawByFiftyMoves() ? draw('fifty_move_rule')
          : null;
        return result ? { ...next, drawOffer: null, result } : next;
      }
    }
  },

  getPublicState(s) {
    const c = new Chess(s.fen);
    return {
      fen: s.fen,
      turn: c.turn(),
      turnPlayerId: c.turn() === 'w' ? s.white : s.black,
      players: { white: s.white, black: s.black },
      lastMove: s.lastMove,
      check: c.inCheck(),
      history: s.moves,
      clocks: { ...s.clocks, running: !s.result },
      drawOffer: s.drawOffer,
      result: s.result,
    };
  },

  getPrivateState: () => null,
  checkOutcome: (s) => s.result,
  nextDeadline: deadline,

  onTimeout(s, ctx) {
    const d = deadline(s);
    return d !== null && ctx.now >= d ? timeout(s, ctx.now) : s;
  },

  onPlayerLeave(s, playerId, ctx) {
    const me = sideOf(s, playerId);
    if (!me || s.result) return s;
    return finish(s, ctx.now, win(idOf(s, other(me)), 'forfeit'));
  },
};
