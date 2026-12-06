import { z } from 'zod';
import type { EngineCtx, GameEngine, GameOutcome, ValidationResult } from '../../engine';

export const BAU_CUA_SYMBOLS = [
  { id: 0, name: 'Bầu', emoji: '🎃' },
  { id: 1, name: 'Cua', emoji: '🦀' },
  { id: 2, name: 'Tôm', emoji: '🦐' },
  { id: 3, name: 'Cá', emoji: '🐟' },
  { id: 4, name: 'Gà', emoji: '🐓' },
  { id: 5, name: 'Nai', emoji: '🦌' },
] as const;

export interface BauCuaState {
  players: string[];
  round: number;
  rounds: number;
  phase: 'betting' | 'results' | 'finished';
  balances: Record<string, number>;
  bets: Record<string, number[]>;
  dice: number[] | null;
  history: { round: number; dice: number[]; balances: Record<string, number> }[];
  outcome: GameOutcome | null;
}

const settingsSchema = z.object({
  rounds: z.number().int().min(3).max(20).default(10),
  startingBalance: z.number().int().min(100).max(10000).default(1000),
});
const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('bet'), symbol: z.number().int().min(0).max(5), amount: z.number().int().min(10).max(10000) }),
  z.object({ type: z.literal('clear_bets') }),
  z.object({ type: z.literal('roll') }),
  z.object({ type: z.literal('next_round') }),
]);
const bad = (code: string, message: string): ValidationResult => ({ ok: false, code, message });
const makeOutcome = (s: BauCuaState): GameOutcome => {
  const high = Math.max(...s.players.map((p) => s.balances[p] ?? 0));
  const winners = s.players.filter((p) => s.balances[p] === high);
  return { status: winners.length > 1 ? 'DRAW' : 'WIN', winnerIds: winners.length > 1 ? [] : winners, scores: Object.fromEntries(s.players.map((p) => [p, s.balances[p] ?? 0])), reason: 'highest_balance' };
};

export const baucua: GameEngine<BauCuaState> = {
  meta: { code: 'baucua', name: 'Bầu cua', minPlayers: 2, maxPlayers: 8, rulesVersion: '1.0.0' },
  parseSettings: (raw) => settingsSchema.parse(raw ?? {}),
  createInitialState({ playerIds, settings }) {
    if (playerIds.length < 2 || playerIds.length > 8) throw new Error('baucua: cần 2–8 người chơi');
    const { rounds, startingBalance } = settingsSchema.parse(settings ?? {});
    return { players: [...playerIds], round: 1, rounds, phase: 'betting', balances: Object.fromEntries(playerIds.map((p) => [p, startingBalance])), bets: Object.fromEntries(playerIds.map((p) => [p, Array(6).fill(0)])), dice: null, history: [], outcome: null };
  },
  validateAction(s, playerId, raw) {
    const parsed = actionSchema.safeParse(raw);
    if (!parsed.success) return bad('BAD_ACTION', 'Hành động không hợp lệ');
    if (!s.players.includes(playerId)) return bad('NOT_A_PLAYER', 'Bạn không ở trong ván này');
    if (s.phase === 'finished') return bad('GAME_OVER', 'Ván đã kết thúc');
    const a = parsed.data;
    if (a.type === 'next_round') {
      return s.phase === 'results' ? { ok: true } : bad('NOT_READY', 'Hãy lắc xúc xắc trước');
    }
    if (s.phase !== 'betting') return bad('BETTING_CLOSED', 'Vòng cược đã khóa');
    if (a.type === 'roll') return playerId === s.players[(s.round - 1) % s.players.length] ? { ok: true } : bad('NOT_ROLLER', 'Chưa đến lượt lắc của bạn');
    if (s.bets[playerId] === undefined) return bad('NOT_A_PLAYER', 'Bạn không ở trong ván này');
    if (a.type === 'clear_bets') return { ok: true };
    const current = s.bets[playerId]!;
    const currentTotal = current.reduce((sum, value) => sum + value, 0);
    const available = (s.balances[playerId] ?? 0) - currentTotal + current[a.symbol]!;
    if (a.amount > available) return bad('INSUFFICIENT_BALANCE', 'Số cược vượt quá số dư còn lại');
    return { ok: true };
  },
  applyAction(s, playerId, raw, ctx) {
    const a = actionSchema.parse(raw);
    const n: BauCuaState = structuredClone(s);
    if (a.type === 'bet') {
      n.bets[playerId]![a.symbol] = a.amount;
      return n;
    }
    if (a.type === 'clear_bets') {
      n.bets[playerId] = Array(6).fill(0);
      return n;
    }
    if (a.type === 'roll') {
      const dice = Array.from({ length: 3 }, () => ctx.rng.int(6));
      for (const pid of n.players) {
        const bets = n.bets[pid] ?? Array(6).fill(0);
        const wager = bets.reduce((sum, value) => sum + value, 0);
        const counts = Array(6).fill(0) as number[];
        for (const symbol of dice) counts[symbol]!++;
        const payout = counts.reduce((sum, count, symbol) => sum + (count ? bets[symbol]! * (count + 1) : 0), 0);
        n.balances[pid] = (n.balances[pid] ?? 0) - wager + payout;
      }
      n.dice = dice;
      n.phase = 'results';
      n.history = [...n.history, { round: n.round, dice: [...dice], balances: { ...n.balances } }].slice(-20);
      if (n.round >= n.rounds || n.players.filter((p) => n.balances[p]! > 0).length <= 1) {
        n.phase = 'finished';
        n.outcome = makeOutcome(n);
      }
      return n;
    }
    n.round++;
    n.dice = null;
    n.bets = Object.fromEntries(n.players.map((p) => [p, Array(6).fill(0)]));
    n.phase = 'betting';
    return n;
  },
  getPublicState: (s) => s,
  getPrivateState: () => null,
  checkOutcome: (s) => s.outcome,
  onPlayerLeave(s, playerId) {
    if (s.outcome || !s.players.includes(playerId)) return s;
    const n = structuredClone(s);
    n.players = n.players.filter((p) => p !== playerId);
    if (n.players.length <= 1) {
      n.phase = 'finished';
      n.outcome = n.players.length ? { status: 'WIN', winnerIds: [...n.players], reason: 'opponent_left' } : { status: 'DRAW', winnerIds: [], reason: 'all_left' };
    }
    return n;
  },
};

