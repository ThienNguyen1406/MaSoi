import { z } from 'zod';
import type { GameEngine, GameOutcome, ValidationResult } from '../../engine';

export type MazeDirection = 'up' | 'right' | 'down' | 'left';
export interface MazeCell { walls: Record<MazeDirection, boolean> }
export interface MazePoint { x: number; y: number }
export interface MazeState {
  players: string[];
  size: number;
  cells: MazeCell[][];
  portals: [MazePoint, MazePoint][];
  positions: Record<string, MazePoint>;
  moves: Record<string, number>;
  outcome: GameOutcome | null;
  lastMove: { playerId: string; direction: MazeDirection | 'portal'; from: MazePoint; to: MazePoint } | null;
}

const settingsSchema = z.object({ size: z.union([z.literal(8), z.literal(12), z.literal(16)]).default(8), portals: z.boolean().default(true) });
const actionSchema = z.discriminatedUnion('type', [z.object({ type: z.literal('move'), direction: z.enum(['up', 'right', 'down', 'left']) }), z.object({ type: z.literal('portal') })]);
const delta: Record<MazeDirection, MazePoint> = { up: { x: 0, y: -1 }, right: { x: 1, y: 0 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 } };
const opposite: Record<MazeDirection, MazeDirection> = { up: 'down', right: 'left', down: 'up', left: 'right' };
const bad = (code: string, message: string): ValidationResult => ({ ok: false, code, message });

function generateMaze(size: number, rng: { int(max: number): number }): MazeCell[][] {
  const cells = Array.from({ length: size }, () => Array.from({ length: size }, (): MazeCell => ({ walls: { up: true, right: true, down: true, left: true } })));
  const visited = new Set<string>(['0,0']);
  const stack: MazePoint[] = [{ x: 0, y: 0 }];
  const dirs: MazeDirection[] = ['up', 'right', 'down', 'left'];
  while (stack.length) {
    const at = stack[stack.length - 1]!;
    const options = dirs.filter((d) => {
      const dxy = delta[d], x = at.x + dxy.x, y = at.y + dxy.y;
      return x >= 0 && x < size && y >= 0 && y < size && !visited.has(`${x},${y}`);
    });
    if (!options.length) { stack.pop(); continue; }
    const d = options[rng.int(options.length)]!, dxy = delta[d], nx = at.x + dxy.x, ny = at.y + dxy.y;
    cells[at.y]![at.x]!.walls[d] = false;
    cells[ny]![nx]!.walls[opposite[d]] = false;
    visited.add(`${nx},${ny}`);
    stack.push({ x: nx, y: ny });
  }
  // A few extra passages make the race less predictable than a single winding corridor.
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (x + 1 < size && cells[y]![x]!.walls.right && rng.int(24) === 0) {
      cells[y]![x]!.walls.right = false; cells[y]![x + 1]!.walls.left = false;
    }
    if (y + 1 < size && cells[y]![x]!.walls.down && rng.int(24) === 0) {
      cells[y]![x]!.walls.down = false; cells[y + 1]![x]!.walls.up = false;
    }
  }
  return cells;
}

function makePortals(size: number, enabled: boolean, rng: { int(max: number): number }): [MazePoint, MazePoint][] {
  if (!enabled) return [];
  const points: MazePoint[] = [];
  for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) points.push({ x, y });
  for (let i = points.length - 1; i > 0; i--) { const j = rng.int(i + 1); [points[i], points[j]] = [points[j]!, points[i]!]; }
  return [[points[0]!, points[1]!], [points[2]!, points[3]!]];
}

export const maze: GameEngine<MazeState> = {
  meta: { code: 'maze', name: 'Mê cung', minPlayers: 2, maxPlayers: 8, rulesVersion: '1.0.0' },
  parseSettings: (raw) => settingsSchema.parse(raw ?? {}),
  createInitialState({ playerIds, settings }, ctx) {
    if (playerIds.length < 2 || playerIds.length > 8) throw new Error('maze: cần 2–8 người chơi');
    const { size, portals: withPortals } = settingsSchema.parse(settings ?? {});
    return { players: [...playerIds], size, cells: generateMaze(size, ctx.rng), portals: makePortals(size, withPortals, ctx.rng), positions: Object.fromEntries(playerIds.map((p) => [p, { x: 0, y: 0 }])), moves: Object.fromEntries(playerIds.map((p) => [p, 0])), outcome: null, lastMove: null };
  },
  validateAction(s, playerId, raw) {
    const parsed = actionSchema.safeParse(raw);
    if (!parsed.success) return bad('BAD_ACTION', 'Nước đi không hợp lệ');
    if (!s.players.includes(playerId)) return bad('NOT_A_PLAYER', 'Bạn không ở trong ván này');
    if (s.outcome) return bad('GAME_OVER', 'Đã có người về đích');
    const at = s.positions[playerId]!;
    if (parsed.data.type === 'portal') return s.portals.some((pair) => (pair[0].x === at.x && pair[0].y === at.y) || (pair[1].x === at.x && pair[1].y === at.y)) ? { ok: true } : bad('NO_PORTAL', 'Bạn không đứng trên cổng dịch chuyển');
    if (s.cells[at.y]![at.x]!.walls[parsed.data.direction]) return bad('WALL', 'Lối này đang bị chặn');
    return { ok: true };
  },
  applyAction(s, playerId, raw) {
    const a = actionSchema.parse(raw), n: MazeState = structuredClone(s), from = { ...n.positions[playerId]! };
    let to = { ...from };
    if (a.type === 'move') { const d = delta[a.direction]; to = { x: from.x + d.x, y: from.y + d.y }; }
    else {
      const pair = n.portals.find((entry) => (entry[0].x === from.x && entry[0].y === from.y) || (entry[1].x === from.x && entry[1].y === from.y))!;
      const dest = pair[0].x === from.x && pair[0].y === from.y ? pair[1] : pair[0];
      to = { ...dest };
    }
    n.positions[playerId] = to;
    n.moves[playerId] = (n.moves[playerId] ?? 0) + 1;
    n.lastMove = { playerId, direction: a.type === 'move' ? a.direction : 'portal', from, to };
    if (to.x === n.size - 1 && to.y === n.size - 1) n.outcome = { status: 'WIN', winnerIds: [playerId], scores: { [playerId]: -(n.moves[playerId] ?? 0) }, reason: 'first_to_exit' };
    return n;
  },
  getPublicState: (s) => s,
  getPrivateState: () => null,
  checkOutcome: (s) => s.outcome,
  onPlayerLeave(s, playerId) {
    if (s.outcome || !s.players.includes(playerId)) return s;
    const players = s.players.filter((p) => p !== playerId);
    if (players.length === 1) return { ...s, players, outcome: { status: 'WIN', winnerIds: players, reason: 'opponent_left' } };
    return { ...s, players };
  },
};

