/**
 * Caro (Gomoku), rules v1.0.0 — frozen in docs/IMPLEMENTATION.md:
 * - Board `settings.size` x size (10–19, default 15). Freestyle: no Renju restrictions.
 * - 2 players. Seat 0 plays X and moves first, seat 1 plays O; turns alternate.
 * - 5 OR MORE in a row (horizontal, vertical, either diagonal) wins: overlines count.
 * - Full board without a winner = draw.
 * - Actions: {type:'place', x, y} (x = column, y = row, 0-based), {type:'resign'} (any time, by either player).
 * - Optional turn clock `settings.turnSeconds` (0 = off, else 10–120): when it runs out, the player to move loses.
 * - A player leaving mid-match forfeits.
 */
import { z } from 'zod';
import type { GameEngine, GameOutcome } from '../../engine';

export type Cell = [x: number, y: number];

export interface CaroState {
  size: number;
  /** Row-major, `size*size` chars: '.' empty, 'x', 'o'. Index = y*size + x. */
  board: string;
  /** [X player id, O player id]. */
  players: [string, string];
  /** Player id to move, null once finished. */
  turn: string | null;
  lastMove: Cell | null;
  /** Every cell of the winning run (5 or more), null otherwise. */
  winLine: Cell[] | null;
  finished: GameOutcome | null;
  turnSeconds: number;
  /** Epoch ms when the player to move times out, null when the clock is off or the game is over. */
  deadline: number | null;
}

/** Public state = the whole state (nothing hidden in Caro). */
export type CaroPublicState = CaroState;

const settingsSchema = z.object({
  size: z.number().int().min(10).max(19).default(15),
  turnSeconds: z.union([z.literal(0), z.number().int().min(10).max(120)]).default(0),
});

const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('place'), x: z.number().int(), y: z.number().int() }),
  z.object({ type: z.literal('resign') }),
]);

const DIRS: Cell[] = [[1, 0], [0, 1], [1, 1], [1, -1]];

/** Cells of the longest run through (x, y) if it is 5 or more, else null. */
function findWinLine(board: string, size: number, x: number, y: number): Cell[] | null {
  const mark = board[y * size + x];
  const at = (cx: number, cy: number) => cx >= 0 && cy >= 0 && cx < size && cy < size && board[cy * size + cx] === mark;
  for (const [dx, dy] of DIRS) {
    let sx = x, sy = y;
    while (at(sx - dx, sy - dy)) { sx -= dx; sy -= dy; }
    const line: Cell[] = [];
    for (let cx = sx, cy = sy; at(cx, cy); cx += dx, cy += dy) line.push([cx, cy]);
    if (line.length >= 5) return line;
  }
  return null;
}

function finish(state: CaroState, outcome: GameOutcome, winLine: Cell[] | null = null): CaroState {
  return { ...state, turn: null, deadline: null, finished: outcome, winLine };
}

const opponent = (state: CaroState, playerId: string) => (state.players[0] === playerId ? state.players[1] : state.players[0]);

export const caro: GameEngine<CaroState, CaroPublicState, null> = {
  meta: { code: 'caro', name: 'Caro', minPlayers: 2, maxPlayers: 2, rulesVersion: '1.0.0' },

  parseSettings(raw) {
    return settingsSchema.parse(raw ?? {});
  },

  createInitialState({ playerIds, settings }, ctx) {
    if (playerIds.length !== 2) throw new Error('caro: cần đúng 2 người chơi');
    const { size, turnSeconds } = settingsSchema.parse(settings);
    return {
      size,
      board: '.'.repeat(size * size),
      players: [playerIds[0]!, playerIds[1]!],
      turn: playerIds[0]!,
      lastMove: null,
      winLine: null,
      finished: null,
      turnSeconds,
      deadline: turnSeconds ? ctx.now + turnSeconds * 1000 : null,
    };
  },

  validateAction(state, playerId, action) {
    const parsed = actionSchema.safeParse(action);
    if (!parsed.success) return { ok: false, code: 'BAD_ACTION', message: 'Hành động không hợp lệ' };
    if (!state.players.includes(playerId)) return { ok: false, code: 'NOT_A_PLAYER', message: 'Bạn không phải người chơi trong ván này' };
    if (state.finished) return { ok: false, code: 'GAME_OVER', message: 'Ván đã kết thúc' };
    const a = parsed.data;
    if (a.type === 'resign') return { ok: true };
    if (state.turn !== playerId) return { ok: false, code: 'NOT_YOUR_TURN', message: 'Chưa đến lượt bạn' };
    if (a.x < 0 || a.y < 0 || a.x >= state.size || a.y >= state.size) return { ok: false, code: 'OUT_OF_BOUNDS', message: 'Ô nằm ngoài bàn cờ' };
    if (state.board[a.y * state.size + a.x] !== '.') return { ok: false, code: 'CELL_TAKEN', message: 'Ô này đã có quân' };
    return { ok: true };
  },

  applyAction(state, playerId, action, ctx) {
    const a = actionSchema.parse(action);
    if (a.type === 'resign') {
      return finish(state, { status: 'WIN', winnerIds: [opponent(state, playerId)], reason: 'resign' });
    }
    const i = a.y * state.size + a.x;
    const mark = state.players[0] === playerId ? 'x' : 'o';
    const board = state.board.slice(0, i) + mark + state.board.slice(i + 1);
    const next: CaroState = { ...state, board, lastMove: [a.x, a.y] };
    const winLine = findWinLine(board, state.size, a.x, a.y);
    if (winLine) return finish(next, { status: 'WIN', winnerIds: [playerId], reason: 'five_in_row' }, winLine);
    if (!board.includes('.')) return finish(next, { status: 'DRAW', winnerIds: [], reason: 'board_full' });
    return { ...next, turn: opponent(state, playerId), deadline: state.turnSeconds ? ctx.now + state.turnSeconds * 1000 : null };
  },

  getPublicState: (state) => state,
  getPrivateState: () => null,
  checkOutcome: (state) => state.finished,
  nextDeadline: (state) => state.deadline,

  onTimeout(state, ctx) {
    if (state.finished || state.deadline === null || ctx.now < state.deadline || !state.turn) return state;
    return finish(state, { status: 'WIN', winnerIds: [opponent(state, state.turn)], reason: 'timeout' });
  },

  onPlayerLeave(state, playerId) {
    if (state.finished || !state.players.includes(playerId)) return state;
    return finish(state, { status: 'WIN', winnerIds: [opponent(state, playerId)], reason: 'left' });
  },
};
