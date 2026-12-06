import { z } from 'zod';
import type { EngineCtx, GameEngine, GameOutcome, ValidationResult } from '../../engine';
import { shuffle } from '../../rng';

export type RGB = [number, number, number];
export interface ColorCard { id: number; color: RGB; opacity: number; label: string }
export interface IroKarutaState {
  players: string[];
  phase: 'playing' | 'summary' | 'finished';
  round: number;
  maxRounds: number;
  targetColor: RGB;
  availableCards: ColorCard[];
  answerCardIds: number[];
  selections: Record<string, number[]>;
  finishedAt: Record<string, number | null>;
  scores: Record<string, number>;
  roundStartTime: number;
  deadline: number;
  outcome: GameOutcome | null;
}
export interface IroKarutaPublicState {
  players: string[];
  phase: IroKarutaState['phase'];
  round: number;
  maxRounds: number;
  targetColor: RGB;
  availableCards: ColorCard[];
  finished: Record<string, boolean>;
  scores: Record<string, number>;
  deadline: number | null;
  outcome: GameOutcome | null;
}
export interface IroKarutaPrivateState { selectedIds: number[] }

const INKS: { color: RGB; label: string }[] = [
  { color: [0, 255, 255], label: 'C' }, { color: [255, 0, 255], label: 'M' }, { color: [255, 255, 0], label: 'Y' }, { color: [0, 0, 0], label: 'K' }, { color: [255, 255, 255], label: 'W' },
];
const OPACITIES = [0.3, 0.5, 0.7];
const allCards = (): ColorCard[] => INKS.flatMap((ink, i) => OPACITIES.map((opacity, level) => ({ id: i * 3 + level, color: [...ink.color] as RGB, opacity, label: ink.label })));
const settingsSchema = z.object({ rounds: z.number().int().min(3).max(8).default(5) });
const actionSchema = z.discriminatedUnion('type', [z.object({ type: z.literal('add_card'), cardId: z.number().int().min(0).max(14) }), z.object({ type: z.literal('remove_card'), cardId: z.number().int().min(0).max(14) }), z.object({ type: z.literal('next_round') })]);
const bad = (code: string, message: string): ValidationResult => ({ ok: false, code, message });

function blend(cards: ColorCard[]): RGB {
  let result: RGB = [255, 255, 255];
  for (const card of cards.filter((c) => c.label !== 'W')) {
    const color = card.color.map((v) => Math.round(255 + (v - 255) * card.opacity)) as RGB;
    result = result.map((v, i) => Math.round(v * color[i]! / 255)) as RGB;
  }
  for (const card of cards.filter((c) => c.label === 'W')) result = result.map((v) => Math.round(v + (255 - v) * card.opacity)) as RGB;
  return result;
}
function similarity(a: RGB, b: RGB): number {
  const d = Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
  return Math.round(Math.max(0, (1 - d / 441.67) * 100));
}
function newRound(s: IroKarutaState, ctx: EngineCtx): IroKarutaState {
  const palette = allCards();
  const deck = shuffle(palette, ctx.rng);
  const answerCount = ctx.rng.int(2) + 2;
  const firstInk = deck.find((card) => card.label !== 'W')!;
  const answer = [firstInk, ...deck.filter((card) => card.id !== firstInk.id).slice(0, answerCount - 1)];
  const cards = shuffle(palette, ctx.rng);
  return { ...s, phase: 'playing', targetColor: blend(answer), availableCards: cards, answerCardIds: answer.map((card) => card.id), selections: Object.fromEntries(s.players.map((p) => [p, []])), finishedAt: Object.fromEntries(s.players.map((p) => [p, null])), roundStartTime: ctx.now, deadline: ctx.now + 120_000, outcome: null };
}
function finishRound(s: IroKarutaState): IroKarutaState {
  const n = { ...s, phase: s.round >= s.maxRounds ? 'finished' as const : 'summary' as const, deadline: 0 };
  if (n.phase === 'finished') {
    const high = Math.max(...n.players.map((p) => n.scores[p] ?? 0));
    const winners = n.players.filter((p) => n.scores[p] === high);
    n.outcome = { status: winners.length > 1 ? 'DRAW' : 'WIN', winnerIds: winners.length > 1 ? [] : winners, scores: { ...n.scores }, reason: 'highest_score' };
  }
  return n;
}

export const irokaruta: GameEngine<IroKarutaState, IroKarutaPublicState, IroKarutaPrivateState> = {
  meta: { code: 'irokaruta', name: 'Iro Karuta', minPlayers: 2, maxPlayers: 8, rulesVersion: '1.0.0' },
  parseSettings: (raw) => settingsSchema.parse(raw ?? {}),
  createInitialState({ playerIds, settings }, ctx) {
    if (playerIds.length < 2 || playerIds.length > 8) throw new Error('irokaruta: cần 2–8 người chơi');
    const { rounds } = settingsSchema.parse(settings ?? {});
    const state: IroKarutaState = { players: [...playerIds], phase: 'playing', round: 1, maxRounds: rounds, targetColor: [255, 255, 255], availableCards: [], answerCardIds: [], selections: {}, finishedAt: {}, scores: Object.fromEntries(playerIds.map((p) => [p, 0])), roundStartTime: ctx.now, deadline: 0, outcome: null };
    return newRound(state, ctx);
  },
  validateAction(s, playerId, raw) {
    const parsed = actionSchema.safeParse(raw);
    if (!parsed.success) return bad('BAD_ACTION', 'Thao tác không hợp lệ');
    if (!s.players.includes(playerId)) return bad('NOT_A_PLAYER', 'Bạn không ở trong ván này');
    const a = parsed.data;
    if (a.type === 'next_round') return s.phase === 'summary' ? { ok: true } : bad('ROUND_ACTIVE', 'Vòng chơi chưa kết thúc');
    if (s.phase !== 'playing') return bad('ROUND_OVER', 'Vòng chơi đã kết thúc');
    if (s.finishedAt[playerId] !== null) return bad('ALREADY_SOLVED', 'Bạn đã tìm được màu mục tiêu');
    const chosen = s.selections[playerId] ?? [];
    if (a.type === 'add_card') {
      if (!s.availableCards.some((card) => card.id === a.cardId) || chosen.includes(a.cardId)) return bad('CARD_UNAVAILABLE', 'Lá màu này không thể chọn');
      if (chosen.length >= 6) return bad('ZONE_FULL', 'Bạn đã dùng tối đa 6 lá màu');
    } else if (!chosen.includes(a.cardId)) return bad('CARD_NOT_SELECTED', 'Lá màu không nằm trên bàn của bạn');
    return { ok: true };
  },
  applyAction(s, playerId, raw, ctx) {
    const a = actionSchema.parse(raw);
    if (a.type === 'next_round') return newRound({ ...s, round: s.round + 1 }, ctx);
    const n: IroKarutaState = structuredClone(s);
    const chosen = n.selections[playerId]!;
    if (a.type === 'add_card') chosen.push(a.cardId);
    else n.selections[playerId] = chosen.filter((id) => id !== a.cardId);
    const cards = (n.selections[playerId] ?? []).map((id) => n.availableCards.find((card) => card.id === id)!).filter(Boolean);
    if (cards.length && similarity(blend(cards), n.targetColor) === 100) {
      n.finishedAt[playerId] = ctx.now;
      n.scores[playerId] = (n.scores[playerId] ?? 0) + Math.max(100, Math.round(1000 - (ctx.now - n.roundStartTime) / 100));
      if (n.players.every((p) => n.finishedAt[p] !== null)) return finishRound(n);
    }
    return n;
  },
  getPublicState(s) { return { players: s.players, phase: s.phase, round: s.round, maxRounds: s.maxRounds, targetColor: s.targetColor, availableCards: s.availableCards, finished: Object.fromEntries(s.players.map((p) => [p, s.finishedAt[p] !== null])), scores: s.scores, deadline: s.phase === 'playing' ? s.deadline : null, outcome: s.outcome }; },
  getPrivateState(s, playerId) { return s.players.includes(playerId) ? { selectedIds: [...(s.selections[playerId] ?? [])] } : null; },
  checkOutcome: (s) => s.outcome,
  nextDeadline: (s) => s.phase === 'playing' ? s.deadline : null,
  onTimeout(s, ctx) {
    if (s.phase !== 'playing' || ctx.now < s.deadline) return s;
    return finishRound(s);
  },
  onPlayerLeave(s, playerId, ctx) {
    if (!s.players.includes(playerId) || s.phase === 'finished') return s;
    const n = structuredClone(s);
    n.players = n.players.filter((p) => p !== playerId);
    delete n.selections[playerId]; delete n.finishedAt[playerId]; delete n.scores[playerId];
    if (!n.players.length) return { ...n, phase: 'finished', deadline: 0, outcome: { status: 'DRAW', winnerIds: [], reason: 'all_left' } };
    if (n.players.length === 1) return { ...n, phase: 'finished', deadline: 0, outcome: { status: 'WIN', winnerIds: [...n.players], scores: { ...n.scores }, reason: 'opponent_left' } };
    if (n.players.every((p) => n.finishedAt[p] !== null)) return finishRound(n);
    return n;
  },
};

