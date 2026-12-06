import { z } from 'zod';
import type { GameEngine, GameOutcome, ValidationResult } from '../../engine';

export type ParaboxDirection = 'up' | 'right' | 'down' | 'left';
export interface ParaboxBox { id: string; x: number; y: number; innerLevelId?: string }
export interface ParaboxLevel { id: string; width: number; height: number; walls: boolean[][]; goals: boolean[][]; boxes: ParaboxBox[] }
export interface ParaboxFrame { parentLevelId: string; parentBoxId: string }
export interface ParaboxState {
  playerId: string;
  levels: Record<string, ParaboxLevel>;
  currentLevelId: string;
  position: { x: number; y: number };
  stack: ParaboxFrame[];
  moves: number;
  lastMove: { from: { x: number; y: number }; to: { x: number; y: number }; direction: ParaboxDirection | 'enter' | 'reset'; at: number } | null;
  outcome: GameOutcome | null;
}

const settingsSchema = z.object({});
const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('move'), direction: z.enum(['up', 'right', 'down', 'left']) }),
  z.object({ type: z.literal('enter') }),
  z.object({ type: z.literal('reset') }),
]);
const bad = (code: string, message: string): ValidationResult => ({ ok: false, code, message });
const STEP: Record<ParaboxDirection, { x: number; y: number }> = { up: { x: 0, y: -1 }, right: { x: 1, y: 0 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 } };

function level(id: string, rows: string[], links: Record<string, string> = {}): { data: ParaboxLevel; start: { x: number; y: number } } {
  const width = Math.max(...rows.map((row) => row.length));
  const walls: boolean[][] = [], goals: boolean[][] = [], boxes: ParaboxBox[] = [];
  let start = { x: 1, y: 1 };
  for (let y = 0; y < rows.length; y++) {
    const wallRow: boolean[] = [], goalRow: boolean[] = [];
    for (let x = 0; x < width; x++) {
      const char = rows[y]![x] ?? '#';
      wallRow.push(char === '#');
      goalRow.push(char === 'G');
      if (char === '@') start = { x, y };
      if (char === 'b' || char === 'N') boxes.push({ id: `${id}-box-${boxes.length}`, x, y, ...(links[`${x},${y}`] ? { innerLevelId: links[`${x},${y}`] } : {}) });
    }
    walls.push(wallRow); goals.push(goalRow);
  }
  return { data: { id, width, height: rows.length, walls, goals, boxes }, start };
}

function initial(playerId: string, now: number): ParaboxState {
  const root = level('root', [
    '########', '#......#', '#@.N.G.#', '#......#', '#.b..G.#', '#......#', '########',
  ], { '3,2': 'chamber' });
  const chamber = level('chamber', [
    '##.##', '#...#', '.b.G#', '#...#', '#####',
  ]);
  return { playerId, levels: { root: root.data, chamber: chamber.data }, currentLevelId: 'root', position: root.start, stack: [], moves: 0, lastMove: { from: root.start, to: root.start, direction: 'reset', at: now }, outcome: null };
}

function boxAt(levelData: ParaboxLevel, x: number, y: number): ParaboxBox | undefined { return levelData.boxes.find((box) => box.x === x && box.y === y); }
function goalFilled(state: ParaboxState): boolean {
  return Object.values(state.levels).every((levelData) => levelData.goals.every((row, y) => row.every((goal, x) => !goal || !!boxAt(levelData, x, y))));
}
function inBounds(levelData: ParaboxLevel, x: number, y: number): boolean { return x >= 0 && y >= 0 && x < levelData.width && y < levelData.height; }
function blocked(levelData: ParaboxLevel, x: number, y: number): boolean { return !inBounds(levelData, x, y) || levelData.walls[y]![x]!; }

function pushBox(levelData: ParaboxLevel, box: ParaboxBox, direction: ParaboxDirection, state: ParaboxState, depth = 0): boolean {
  if (depth > 8) return false;
  const d = STEP[direction], nx = box.x + d.x, ny = box.y + d.y;
  if (blocked(levelData, nx, ny) || (state.currentLevelId === levelData.id && state.position.x === nx && state.position.y === ny)) return false;
  const nextBox = boxAt(levelData, nx, ny);
  if (nextBox && !pushBox(levelData, nextBox, direction, state, depth + 1)) return false;
  box.x = nx; box.y = ny;
  return true;
}

function availableEnterBoxes(s: ParaboxState): ParaboxBox[] {
  const current = s.levels[s.currentLevelId]!;
  // This level's doorway opens on the left edge, matching its designed entry tile.
  return current.boxes.filter((box) => box.innerLevelId && s.position.x === box.x - 1 && s.position.y === box.y);
}

export const parabox: GameEngine<ParaboxState> = {
  meta: { code: 'parabox', name: 'Parabox', minPlayers: 1, maxPlayers: 1, rulesVersion: '1.0.0' },
  parseSettings(raw) { return settingsSchema.parse(raw ?? {}); },
  createInitialState({ playerIds }, ctx) {
    if (playerIds.length !== 1) throw new Error('parabox: phòng giải đố dành cho 1 người');
    return initial(playerIds[0]!, ctx.now);
  },
  validateAction(s, playerId, raw) {
    const parsed = actionSchema.safeParse(raw);
    if (!parsed.success) return bad('BAD_ACTION', 'Thao tác không hợp lệ');
    if (playerId !== s.playerId) return bad('NOT_A_PLAYER', 'Bạn không ở trong phòng này');
    if (parsed.data.type === 'reset') return { ok: true };
    if (s.outcome) return bad('GAME_OVER', 'Câu đố đã hoàn thành');
    if (parsed.data.type === 'enter') return availableEnterBoxes(s).length ? { ok: true } : bad('NO_NESTED_BOX', 'Hãy đứng cạnh một chiếc hộp có không gian bên trong');
    const levelData = s.levels[s.currentLevelId]!, d = STEP[parsed.data.direction], nx = s.position.x + d.x, ny = s.position.y + d.y;
    if (!inBounds(levelData, nx, ny)) return s.stack.length ? { ok: true } : bad('OUT_OF_BOUNDS', 'Không thể đi ra ngoài căn phòng');
    if (blocked(levelData, nx, ny)) return bad('WALL', 'Lối đi bị chặn');
    const box = boxAt(levelData, nx, ny);
    if (box && !pushBox(structuredClone(levelData), structuredClone(box), parsed.data.direction, structuredClone(s))) {
      return box.innerLevelId && availableEnterBoxes(s).some((entry) => entry.id === box.id) ? { ok: true } : bad('BOX_BLOCKED', 'Chiếc hộp không thể đẩy theo hướng đó');
    }
    return { ok: true };
  },
  applyAction(s, playerId, raw, ctx) {
    const a = actionSchema.parse(raw);
    if (a.type === 'reset') return initial(playerId, ctx.now);
    const n: ParaboxState = structuredClone(s), from = { ...n.position };
    if (a.type === 'enter') {
      const box = availableEnterBoxes(n)[0]!;
      n.stack.push({ parentLevelId: n.currentLevelId, parentBoxId: box.id });
      n.currentLevelId = box.innerLevelId!;
      n.position = { x: 0, y: 2 };
      n.lastMove = { from, to: { ...n.position }, direction: 'enter', at: ctx.now };
      n.moves++;
      return n;
    }
    const d = STEP[a.direction], nx = n.position.x + d.x, ny = n.position.y + d.y, current = n.levels[n.currentLevelId]!;
    if (!inBounds(current, nx, ny)) {
      const frame = n.stack[n.stack.length - 1];
      if (!frame) return n;
      const parent = n.levels[frame.parentLevelId]!, container = parent.boxes.find((box) => box.id === frame.parentBoxId);
      if (!container) return n;
      const tx = container.x + d.x, ty = container.y + d.y;
      if (blocked(parent, tx, ty)) return n;
      const obstructing = boxAt(parent, tx, ty);
      if (obstructing && !pushBox(parent, obstructing, a.direction, n)) return n;
      n.stack.pop(); n.currentLevelId = parent.id; n.position = { x: tx, y: ty };
    } else {
      if (blocked(current, nx, ny)) return n;
      const box = boxAt(current, nx, ny);
      if (box && !pushBox(current, box, a.direction, n)) {
        if (!box.innerLevelId || !availableEnterBoxes(n).some((entry) => entry.id === box.id)) return n;
        n.stack.push({ parentLevelId: current.id, parentBoxId: box.id });
        n.currentLevelId = box.innerLevelId;
        n.position = { x: 0, y: 2 };
        n.lastMove = { from, to: { ...n.position }, direction: 'enter', at: ctx.now };
        n.moves++;
        return n;
      }
      n.position = { x: nx, y: ny };
    }
    n.moves++;
    n.lastMove = { from, to: { ...n.position }, direction: a.direction, at: ctx.now };
    if (goalFilled(n)) n.outcome = { status: 'WIN', winnerIds: [playerId], scores: { [playerId]: -n.moves }, reason: 'all_goals_filled' };
    return n;
  },
  getPublicState: (s) => s,
  getPrivateState: () => null,
  checkOutcome: (s) => s.outcome,
  onPlayerLeave(s, playerId) {
    if (s.outcome || playerId !== s.playerId) return s;
    return { ...s, outcome: { status: 'DRAW', winnerIds: [], reason: 'player_left' } };
  },
};

