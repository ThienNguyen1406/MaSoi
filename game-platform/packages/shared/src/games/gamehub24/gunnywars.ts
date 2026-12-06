import { z } from 'zod';
import type { EngineCtx, GameEngine, GameOutcome, ValidationResult } from '../../engine';

export interface GunnyTank { id: string; x: number; y: number; hp: number; maxHp: number }
export interface GunnyPoint { x: number; y: number }
export interface GunnyState {
  players: string[];
  tanks: GunnyTank[];
  terrain: number[];
  width: number;
  height: number;
  turn: string | null;
  wind: number;
  windEnabled: boolean;
  shotNumber: number;
  lastShot: { playerId: string; angle: number; power: number; path: GunnyPoint[]; impact: GunnyPoint; damage: Record<string, number> } | null;
  outcome: GameOutcome | null;
  lastActionAt: number;
}

const settingsSchema = z.object({ wind: z.boolean().default(true) });
const actionSchema = z.object({ type: z.literal('fire'), angle: z.number().int().min(10).max(80), power: z.number().int().min(20).max(100) });
const bad = (code: string, message: string): ValidationResult => ({ ok: false, code, message });
const alive = (s: GunnyState) => s.tanks.filter((tank) => tank.hp > 0);

function aimDirection(tanks: GunnyTank[], playerId: string): number {
  const source = tanks.find((tank) => tank.id === playerId)!;
  const targets = tanks.filter((tank) => tank.hp > 0 && tank.id !== playerId).sort((a, b) => Math.abs(a.x - source.x) - Math.abs(b.x - source.x));
  return (targets[0]?.x ?? source.x) < source.x ? -1 : 1;
}

function trajectory(s: GunnyState, shooter: GunnyTank, angle: number, power: number): GunnyPoint[] {
  const radians = angle * Math.PI / 180, speed = power * 0.05, direction = aimDirection(s.tanks, shooter.id);
  const vx = Math.cos(radians) * speed * direction + s.wind * 0.025, vy = Math.sin(radians) * speed;
  const path: GunnyPoint[] = [];
  for (let step = 1; step <= 160; step++) {
    const t = step * 0.1, x = shooter.x + vx * t, y = shooter.y + vy * t - 0.55 * t * t;
    if (x < 0 || x >= s.width || y < 0 || y > s.height) break;
    const point = { x, y };
    path.push(point);
    if (y <= s.terrain[Math.floor(x)]! + 0.35) return path;
  }
  return path;
}

export const gunnywars: GameEngine<GunnyState> = {
  meta: { code: 'gunnywars', name: 'Gunny Wars', minPlayers: 2, maxPlayers: 4, rulesVersion: '1.0.0' },
  parseSettings: (raw) => settingsSchema.parse(raw ?? {}),
  createInitialState({ playerIds, settings }, ctx) {
    if (playerIds.length < 2 || playerIds.length > 4) throw new Error('gunnywars: cần 2–4 người chơi');
    const { wind: windEnabled } = settingsSchema.parse(settings ?? {});
    const width = 32, height = 16;
    const terrain: number[] = [];
    for (let x = 0; x < width; x++) {
      const previous = x ? terrain[x - 1]! : 4;
      terrain.push(Math.max(2, Math.min(7, previous + ctx.rng.int(3) - 1)));
    }
    const xs = playerIds.map((_, i) => Math.round(3 + i * (width - 6) / Math.max(1, playerIds.length - 1)));
    const tanks = playerIds.map((id, i) => ({ id, x: xs[i]!, y: terrain[xs[i]!]! + 0.7, hp: 100, maxHp: 100 }));
    return { players: [...playerIds], tanks, terrain, width, height, turn: playerIds[0]!, wind: windEnabled ? ctx.rng.int(5) - 2 : 0, windEnabled, shotNumber: 0, lastShot: null, outcome: null, lastActionAt: ctx.now };
  },
  validateAction(s, playerId, raw) {
    const parsed = actionSchema.safeParse(raw);
    if (!parsed.success) return bad('BAD_ACTION', 'Góc bắn hoặc lực bắn không hợp lệ');
    if (!s.players.includes(playerId) || !s.tanks.some((tank) => tank.id === playerId)) return bad('NOT_A_PLAYER', 'Bạn không ở trong ván này');
    if (s.outcome) return bad('GAME_OVER', 'Trận đấu đã kết thúc');
    if (s.turn !== playerId) return bad('NOT_YOUR_TURN', 'Chưa đến lượt bạn');
    if (s.tanks.find((tank) => tank.id === playerId)!.hp <= 0) return bad('TANK_DESTROYED', 'Xe tăng của bạn đã bị phá hủy');
    if (!alive(s).some((tank) => tank.id !== playerId)) return bad('NO_TARGET', 'Không còn mục tiêu');
    return { ok: true };
  },
  applyAction(s, playerId, raw, ctx) {
    const { angle, power } = actionSchema.parse(raw), n: GunnyState = structuredClone(s);
    const shooter = n.tanks.find((tank) => tank.id === playerId)!;
    const path = trajectory(n, shooter, angle, power);
    const impactX = Math.max(0, Math.min(n.width - 1, shooter.x + aimDirection(n.tanks, playerId) * 2));
    const impact = path[path.length - 1] ?? { x: impactX, y: n.terrain[impactX]! + 0.5 };
    const damage: Record<string, number> = {};
    for (const tank of n.tanks) {
      if (tank.hp <= 0) continue;
      const distance = Math.hypot(tank.x - impact.x, tank.y - impact.y);
      if (distance > 2.6) continue;
      const amount = Math.max(5, Math.round(58 * (1 - distance / 3.2)));
      tank.hp = Math.max(0, tank.hp - amount);
      damage[tank.id] = amount;
    }
    n.shotNumber++;
    n.lastShot = { playerId, angle, power, path: path.slice(-48), impact, damage };
    n.lastActionAt = ctx.now;
    const survivors = alive(n);
    if (survivors.length <= 1) {
      n.turn = null;
      n.outcome = survivors.length ? { status: 'WIN', winnerIds: [survivors[0]!.id], reason: 'last_tank' } : { status: 'DRAW', winnerIds: [], reason: 'all_tanks_destroyed' };
      return n;
    }
    let index = n.players.indexOf(playerId);
    do { index = (index + 1) % n.players.length; } while (n.tanks.find((tank) => tank.id === n.players[index])!.hp <= 0);
    n.turn = n.players[index]!;
    n.wind = n.windEnabled ? ctx.rng.int(5) - 2 : 0;
    return n;
  },
  getPublicState: (s) => s,
  getPrivateState: () => null,
  checkOutcome: (s) => s.outcome,
  onPlayerLeave(s, playerId) {
    if (s.outcome || !s.players.includes(playerId)) return s;
    const n: GunnyState = structuredClone(s);
    const tank = n.tanks.find((entry) => entry.id === playerId);
    if (tank) tank.hp = 0;
    const survivors = alive(n);
    if (survivors.length <= 1) {
      n.turn = null;
      n.outcome = survivors.length ? { status: 'WIN', winnerIds: [survivors[0]!.id], reason: 'opponent_left' } : { status: 'DRAW', winnerIds: [], reason: 'all_left' };
      return n;
    }
    if (n.turn === playerId) n.turn = n.players.find((p) => n.tanks.find((t) => t.id === p)!.hp > 0)!;
    return n;
  },
};

