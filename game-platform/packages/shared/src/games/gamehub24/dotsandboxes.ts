import { z } from 'zod';
import type { GameEngine, GameOutcome, ValidationResult } from '../../engine';

export interface DotsAndBoxesState {
  players: [string, string];
  size: number;
  horizontal: boolean[][];
  vertical: boolean[][];
  horizontalOwner: (string | null)[][];
  verticalOwner: (string | null)[][];
  boxes: (string | null)[][];
  scores: Record<string, number>;
  turn: string | null;
  lastLine: { orientation: 'h' | 'v'; row: number; col: number } | null;
  outcome: GameOutcome | null;
}

const settingsSchema = z.object({ size: z.number().int().min(3).max(8).default(5) });
const actionSchema = z.object({ type: z.literal('line'), orientation: z.enum(['h', 'v']), row: z.number().int(), col: z.number().int() });
const bad = (code: string, message: string): ValidationResult => ({ ok: false, code, message });

export const dotsandboxes: GameEngine<DotsAndBoxesState> = {
  meta: { code: 'dotsandboxes', name: 'Nối điểm', minPlayers: 2, maxPlayers: 2, rulesVersion: '1.0.0' },
  parseSettings: (raw) => settingsSchema.parse(raw ?? {}),
  createInitialState({ playerIds, settings }) {
    if (playerIds.length !== 2) throw new Error('dotsandboxes: cần đúng 2 người chơi');
    const { size } = settingsSchema.parse(settings ?? {});
    return { players: [playerIds[0]!, playerIds[1]!], size, horizontal: Array.from({ length: size + 1 }, () => Array(size).fill(false)), vertical: Array.from({ length: size }, () => Array(size + 1).fill(false)), horizontalOwner: Array.from({ length: size + 1 }, () => Array(size).fill(null)), verticalOwner: Array.from({ length: size }, () => Array(size + 1).fill(null)), boxes: Array.from({ length: size }, () => Array(size).fill(null)), scores: { [playerIds[0]!]: 0, [playerIds[1]!]: 0 }, turn: playerIds[0]!, lastLine: null, outcome: null };
  },
  validateAction(s, playerId, raw) {
    const parsed = actionSchema.safeParse(raw);
    if (!parsed.success) return bad('BAD_ACTION', 'Đường kẻ không hợp lệ');
    if (!s.players.includes(playerId)) return bad('NOT_A_PLAYER', 'Bạn không ở trong ván này');
    if (s.outcome) return bad('GAME_OVER', 'Ván đã kết thúc');
    if (s.turn !== playerId) return bad('NOT_YOUR_TURN', 'Chưa đến lượt bạn');
    const { orientation, row, col } = parsed.data;
    const valid = orientation === 'h' ? row >= 0 && row <= s.size && col >= 0 && col < s.size : row >= 0 && row < s.size && col >= 0 && col <= s.size;
    if (!valid) return bad('OUT_OF_BOUNDS', 'Vị trí nằm ngoài bàn');
    if (orientation === 'h' ? s.horizontal[row]![col] : s.vertical[row]![col]) return bad('LINE_TAKEN', 'Đường này đã được nối');
    return { ok: true };
  },
  applyAction(s, playerId, raw) {
    const { orientation, row, col } = actionSchema.parse(raw);
    const n: DotsAndBoxesState = structuredClone(s);
    (orientation === 'h' ? n.horizontal : n.vertical)[row]![col] = true;
    (orientation === 'h' ? n.horizontalOwner : n.verticalOwner)[row]![col] = playerId;
    let completed = 0;
    const adjacent = orientation === 'h'
      ? [[row - 1, col], [row, col]]
      : [[row, col - 1], [row, col]];
    for (const [boxRow, boxCol] of adjacent) {
      if (boxRow! < 0 || boxRow! >= n.size || boxCol! < 0 || boxCol! >= n.size || n.boxes[boxRow!]![boxCol!] !== null) continue;
      if (n.horizontal[boxRow!]![boxCol!] && n.horizontal[boxRow! + 1]![boxCol!] && n.vertical[boxRow!]![boxCol!] && n.vertical[boxRow!]![boxCol! + 1]) {
        n.boxes[boxRow!]![boxCol!] = playerId;
        completed++;
      }
    }
    if (completed) n.scores[playerId] = (n.scores[playerId] ?? 0) + completed;
    n.lastLine = { orientation, row, col };
    const total = n.boxes.flat().filter(Boolean).length;
    if (total === n.size * n.size) {
      const a = n.players[0], b = n.players[1];
      const high = Math.max(n.scores[a] ?? 0, n.scores[b] ?? 0);
      const winners = n.players.filter((p) => n.scores[p] === high);
      n.turn = null;
      n.outcome = { status: winners.length === 2 ? 'DRAW' : 'WIN', winnerIds: winners.length === 2 ? [] : winners, scores: { ...n.scores }, reason: 'boxes_completed' };
    } else if (!completed) n.turn = n.players[0] === playerId ? n.players[1] : n.players[0];
    return n;
  },
  getPublicState: (s) => s,
  getPrivateState: () => null,
  checkOutcome: (s) => s.outcome,
  onPlayerLeave(s, playerId) {
    if (s.outcome || !s.players.includes(playerId)) return s;
    const winner = s.players.find((p) => p !== playerId)!;
    return { ...s, turn: null, outcome: { status: 'WIN', winnerIds: [winner], scores: { ...s.scores }, reason: 'opponent_left' } };
  },
};

