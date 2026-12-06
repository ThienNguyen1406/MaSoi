/**
 * Ma sói (Werewolf) engine, MVP rules frozen in docs/IMPLEMENTATION.md. Fully automated (no human GM).
 *
 * Roles: WOLF, VILLAGER, SEER, GUARD, WITCH (counts from settings.roles, villagers fill the rest;
 * no settings.roles = defaults by player count at start).
 * Phases: NIGHT (step MAIN, then step WITCH) -> DAY -> VOTING -> win check -> NIGHT ... / GAME_OVER.
 * - NIGHT/MAIN: each living wolf sends {type:'wolf_vote', targetId} (living non-wolf). Victim = target with votes from
 *   MORE than half of the living wolves; otherwise no kill. Seer {type:'seer_check', targetId} (living, not self) gets
 *   the target's team privately at once. Guard {type:'guard', targetId} (living, self allowed, not last night's target).
 *   Ends early when every living wolf, seer and guard acted; otherwise at nightSeconds.
 * - NIGHT/WITCH: only if the witch is alive and still has a potion. She sees the wolves' victim privately and sends
 *   {type:'witch', heal:boolean, killId?} once (each potion once per game; kill target living, not herself).
 *   Lasts up to nightSeconds again. Guard or heal saves the victim; the guard does not stop the poison.
 * - DAY: deaths announced, roles of the dead revealed. Ends at daySeconds, or early when every living player sent
 *   {type:'skip_discussion'}.
 * - VOTING: each living player {type:'vote', targetId|null} (null = abstain; any living target). Plurality is eliminated,
 *   tie or no votes = nobody. Live tallies are public; who voted whom is public once the vote closes.
 * - Win check after every night, vote and leave: village wins when no wolf is alive (checked first), wolves win when
 *   living wolves >= living others.
 * Timeouts: missing actions = no action / abstain. Leaving = death (role revealed), then win check.
 * Chat: 'all' = living players in DAY/VOTING, everyone in GAME_OVER; 'wolves' = living wolves; 'dead' = dead players
 * and spectators.
 */
import { z } from 'zod';
import type { EngineCtx, GameEngine, GameOutcome, ValidationResult } from '../../engine';
import { shuffle } from '../../rng';
import { ROLE_INFO, type Role, type Team } from './roles';

export { ROLE_INFO, TEAM_NAME, type Role, type Team } from './roles';

export type Phase = 'NIGHT' | 'DAY' | 'VOTING' | 'GAME_OVER';

export interface RoleCounts { wolf: number; seer: number; guard: number; witch: number }
export interface Settings { roles?: RoleCounts; nightSeconds: number; daySeconds: number; voteSeconds: number }

export interface VoteResult { day: number; votes: Record<string, string | null>; tally: Record<string, number>; eliminatedId: string | null }

export interface State {
  settings: Settings;
  order: string[];
  roles: Record<string, Role>;
  alive: Record<string, boolean>;
  phase: Phase;
  nightStep: 'MAIN' | 'WITCH';
  day: number; // night N is followed by day N
  phaseEndsAt: number | null;
  wolfVotes: Record<string, string>;
  seerChecked: boolean;
  seerResults: { day: number; targetId: string; team: Team }[];
  guardTarget: string | null;
  guardLast: string | null;
  potions: { heal: boolean; kill: boolean };
  victimId: string | null; // wolves' victim, set when the WITCH step starts
  witchActed: boolean;
  witchKillId: string | null;
  healed: boolean;
  skips: string[];
  votes: Record<string, string | null>;
  lastDeaths: string[];
  lastVote: VoteResult | null;
  log: string[]; // public lines; player ids appear as {{id}} for the UI to replace with names
  winner: Team | null;
}

export interface PublicPlayer { id: string; alive: boolean; revealedRole: Role | null }
export interface PublicState {
  phase: Phase;
  day: number;
  phaseEndsAt: number | null;
  players: PublicPlayer[];
  roleCounts: RoleCounts & { villager: number };
  lastDeaths: string[];
  skipped: string[]; // DAY: who asked to skip discussion
  voting: { tally: Record<string, number>; abstain: number; voted: string[] } | null; // VOTING only
  lastVote: VoteResult | null;
  log: string[];
  winner: Team | null;
}
export interface PrivateState {
  role: Role;
  roleName: string;
  description: string;
  team: Team;
  alive: boolean;
  canAct: boolean; // I am a required actor in the current step and have not acted yet
  acted: boolean;
  myVote?: string | null; // VOTING: my vote so far (undefined = not voted)
  wolves?: { teammates: string[]; votes: Record<string, string> };
  seerResults?: { day: number; targetId: string; team: Team }[];
  guardLast?: string | null;
  guardTarget?: string | null;
  witch?: { heal: boolean; kill: boolean; victimId: string | null; step: boolean };
}

// ---------- settings ----------

const int = (min: number, max: number) => z.number().int().min(min).max(max);
const settingsSchema = z.object({
  roles: z.object({ wolf: int(1, 9), seer: int(0, 1), guard: int(0, 1), witch: int(0, 1) }).optional(),
  nightSeconds: int(20, 180).default(45),
  daySeconds: int(30, 600).default(120),
  voteSeconds: int(15, 180).default(45),
});

export function defaultRoles(playerCount: number): RoleCounts {
  const wolf = playerCount <= 8 ? 2 : playerCount <= 12 ? 3 : playerCount <= 16 ? 4 : 5;
  return { wolf, seer: 1, guard: 1, witch: 1 };
}

function checkRoles(r: RoleCounts, n: number): void {
  if (r.wolf * 2 >= n) throw new Error(`Số Sói phải ít hơn một nửa số người chơi (${n} người).`);
  if (r.wolf + r.seer + r.guard + r.witch > n) throw new Error(`Tổng số vai vượt quá số người chơi (${n} người).`);
}

function parseSettings(raw: unknown, playerCount?: number): Record<string, unknown> {
  const r = settingsSchema.safeParse(raw ?? {});
  if (!r.success) throw new Error('Cài đặt Ma sói không hợp lệ.');
  const s: Settings = r.data;
  if (s.roles && playerCount !== undefined) checkRoles(s.roles, playerCount);
  return s as unknown as Record<string, unknown>;
}

// ---------- helpers ----------

const living = (s: State) => s.order.filter((id) => s.alive[id]);
const livingWith = (s: State, role: Role) => living(s).filter((id) => s.roles[id] === role);
const isWolf = (s: State, id: string) => s.roles[id] === 'WOLF';
const p = (id: string) => `{{${id}}}`;
const err = (code: string, message: string): ValidationResult => ({ ok: false, code, message });

function kill(s: State, id: string): void {
  s.alive[id] = false;
}

function checkWin(s: State): void {
  const alive = living(s);
  const wolves = alive.filter((id) => isWolf(s, id)).length;
  if (wolves === 0) s.winner = 'VILLAGE';
  else if (wolves >= alive.length - wolves) s.winner = 'WOLF';
  if (s.winner) {
    s.phase = 'GAME_OVER';
    s.phaseEndsAt = null;
    s.log.push(s.winner === 'VILLAGE' ? 'Phe Dân thắng: không còn Sói nào sống sót.' : 'Phe Sói thắng: số Sói đã bằng hoặc nhiều hơn số người còn lại.');
  }
}

function startNight(s: State, now: number): void {
  s.phase = 'NIGHT';
  s.nightStep = 'MAIN';
  s.day += 1;
  s.phaseEndsAt = now + s.settings.nightSeconds * 1000;
  s.wolfVotes = {};
  s.seerChecked = false;
  s.guardTarget = null;
  s.victimId = null;
  s.witchActed = false;
  s.witchKillId = null;
  s.healed = false;
}

function wolfVictim(s: State): string | null {
  const wolves = livingWith(s, 'WOLF');
  const count: Record<string, number> = {};
  for (const w of wolves) {
    const t = s.wolfVotes[w];
    if (t && s.alive[t]) count[t] = (count[t] ?? 0) + 1;
  }
  return Object.keys(count).find((t) => count[t]! * 2 > wolves.length) ?? null;
}

function endMainNight(s: State, now: number): void {
  s.victimId = wolfVictim(s);
  const witch = livingWith(s, 'WITCH')[0];
  if (witch && (s.potions.heal || s.potions.kill)) {
    s.nightStep = 'WITCH';
    s.phaseEndsAt = now + s.settings.nightSeconds * 1000;
  } else resolveNight(s, now);
}

function resolveNight(s: State, now: number): void {
  const deaths = new Set<string>();
  const v = s.victimId;
  if (v && s.alive[v] && v !== s.guardTarget && !s.healed) deaths.add(v);
  if (s.witchKillId && s.alive[s.witchKillId]) deaths.add(s.witchKillId);
  const list = s.order.filter((id) => deaths.has(id)); // seat order: hides who died from what
  for (const id of list) kill(s, id);
  s.guardLast = s.guardTarget;
  s.lastDeaths = list;
  s.log.push(list.length
    ? `Đêm ${s.day}: ${list.map((id) => `${p(id)} (${ROLE_INFO[s.roles[id]!].name})`).join(', ')} đã chết.`
    : `Đêm ${s.day}: không ai chết.`);
  checkWin(s);
  if (s.winner) return;
  s.phase = 'DAY';
  s.phaseEndsAt = now + s.settings.daySeconds * 1000;
  s.skips = [];
}

function startVoting(s: State, now: number): void {
  s.phase = 'VOTING';
  s.phaseEndsAt = now + s.settings.voteSeconds * 1000;
  s.votes = {};
}

function tallyOf(s: State): Record<string, number> {
  const tally: Record<string, number> = {};
  for (const [voter, t] of Object.entries(s.votes)) if (t && s.alive[voter] && s.alive[t]) tally[t] = (tally[t] ?? 0) + 1;
  return tally;
}

function resolveVote(s: State, now: number): void {
  const tally = tallyOf(s);
  const max = Math.max(0, ...Object.values(tally));
  const top = Object.keys(tally).filter((t) => tally[t] === max);
  const eliminatedId = max > 0 && top.length === 1 ? top[0]! : null;
  s.lastVote = { day: s.day, votes: { ...s.votes }, tally, eliminatedId };
  if (eliminatedId) {
    kill(s, eliminatedId);
    s.log.push(`Ngày ${s.day}: dân làng treo cổ ${p(eliminatedId)} (${ROLE_INFO[s.roles[eliminatedId]!].name}).`);
  } else s.log.push(`Ngày ${s.day}: không ai bị treo cổ.`);
  checkWin(s);
  if (!s.winner) startNight(s, now);
}

/** Move the phase on when it timed out or every required actor acted. */
function advance(s: State, now: number, timeout: boolean): void {
  const alive = living(s);
  if (s.phase === 'NIGHT' && s.nightStep === 'MAIN') {
    const done = livingWith(s, 'WOLF').every((w) => s.wolfVotes[w])
      && (s.seerChecked || livingWith(s, 'SEER').length === 0)
      && (s.guardTarget !== null || livingWith(s, 'GUARD').length === 0);
    if (timeout || done) endMainNight(s, now);
  } else if (s.phase === 'NIGHT') {
    if (timeout || s.witchActed || livingWith(s, 'WITCH').length === 0) resolveNight(s, now);
  } else if (s.phase === 'DAY') {
    if (timeout || alive.every((id) => s.skips.includes(id))) startVoting(s, now);
  } else if (s.phase === 'VOTING') {
    if (timeout || alive.every((id) => id in s.votes)) resolveVote(s, now);
  }
}

/** Whether `id` must still act in the current step. */
function mustAct(s: State, id: string): boolean {
  if (!s.alive[id]) return false;
  const role = s.roles[id];
  if (s.phase === 'NIGHT' && s.nightStep === 'MAIN') {
    return (role === 'WOLF' && !s.wolfVotes[id]) || (role === 'SEER' && !s.seerChecked) || (role === 'GUARD' && s.guardTarget === null);
  }
  if (s.phase === 'NIGHT') return role === 'WITCH' && !s.witchActed;
  if (s.phase === 'DAY') return !s.skips.includes(id);
  if (s.phase === 'VOTING') return !(id in s.votes);
  return false;
}

// ---------- actions ----------

const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('wolf_vote'), targetId: z.string().max(64) }),
  z.object({ type: z.literal('seer_check'), targetId: z.string().max(64) }),
  z.object({ type: z.literal('guard'), targetId: z.string().max(64) }),
  z.object({ type: z.literal('witch'), heal: z.boolean(), killId: z.string().max(64).optional() }),
  z.object({ type: z.literal('vote'), targetId: z.string().max(64).nullable() }),
  z.object({ type: z.literal('skip_discussion') }),
]);
type Action = z.infer<typeof actionSchema>;

const ROLE_FOR: Partial<Record<Action['type'], Role>> = { wolf_vote: 'WOLF', seer_check: 'SEER', guard: 'GUARD', witch: 'WITCH' };

function validate(s: State, pid: string, raw: unknown): ValidationResult {
  const r = actionSchema.safeParse(raw);
  if (!r.success) return err('BAD_ACTION', 'Hành động không hợp lệ.');
  const a = r.data;
  if (s.phase === 'GAME_OVER') return err('WRONG_PHASE', 'Ván đã kết thúc.');
  if (!s.alive[pid]) return err('NOT_ALIVE', 'Bạn đã chết hoặc không tham gia ván này.');
  const need = ROLE_FOR[a.type];
  if (need && s.roles[pid] !== need) return err('NOT_YOUR_ROLE', 'Vai của bạn không có chức năng này.');
  const wrong = err('WRONG_PHASE', 'Không thể làm việc này lúc này.');
  const bad = err('BAD_TARGET', 'Mục tiêu không hợp lệ.');
  const already = err('ALREADY_ACTED', 'Bạn đã hành động trong lượt này.');
  const mainNight = s.phase === 'NIGHT' && s.nightStep === 'MAIN';
  switch (a.type) {
    case 'wolf_vote':
      if (!mainNight) return wrong;
      if (s.wolfVotes[pid]) return already;
      if (!s.alive[a.targetId] || isWolf(s, a.targetId)) return bad;
      return { ok: true };
    case 'seer_check':
      if (!mainNight) return wrong;
      if (s.seerChecked) return already;
      if (!s.alive[a.targetId] || a.targetId === pid) return bad;
      return { ok: true };
    case 'guard':
      if (!mainNight) return wrong;
      if (s.guardTarget !== null) return already;
      if (!s.alive[a.targetId]) return bad;
      if (a.targetId === s.guardLast) return err('GUARD_REPEAT', 'Không thể bảo vệ cùng 1 người 2 đêm liên tiếp.');
      return { ok: true };
    case 'witch':
      if (s.phase !== 'NIGHT' || s.nightStep !== 'WITCH') return wrong;
      if (s.witchActed) return already;
      if (a.heal && !s.potions.heal) return err('POTION_USED', 'Bạn đã dùng bình cứu.');
      if (a.heal && !s.victimId) return err('BAD_TARGET', 'Đêm nay không có ai bị Sói cắn.');
      if (a.killId !== undefined) {
        if (!s.potions.kill) return err('POTION_USED', 'Bạn đã dùng bình độc.');
        if (!s.alive[a.killId] || a.killId === pid) return bad;
      }
      return { ok: true };
    case 'vote':
      if (s.phase !== 'VOTING') return wrong;
      if (pid in s.votes) return already;
      if (a.targetId !== null && !s.alive[a.targetId]) return bad;
      return { ok: true };
    case 'skip_discussion':
      if (s.phase !== 'DAY') return wrong;
      if (s.skips.includes(pid)) return already;
      return { ok: true };
  }
}

function apply(state: State, pid: string, raw: unknown, ctx: EngineCtx): State {
  const s = structuredClone(state);
  const a = actionSchema.parse(raw);
  switch (a.type) {
    case 'wolf_vote': s.wolfVotes[pid] = a.targetId; break;
    case 'seer_check':
      s.seerChecked = true;
      s.seerResults.push({ day: s.day, targetId: a.targetId, team: ROLE_INFO[s.roles[a.targetId]!].team });
      break;
    case 'guard': s.guardTarget = a.targetId; break;
    case 'witch':
      s.witchActed = true;
      if (a.heal) { s.healed = true; s.potions.heal = false; }
      if (a.killId !== undefined) { s.witchKillId = a.killId; s.potions.kill = false; }
      break;
    case 'vote': s.votes[pid] = a.targetId; break;
    case 'skip_discussion': s.skips.push(pid); break;
  }
  advance(s, ctx.now, false);
  return s;
}

// ---------- engine ----------

export const werewolf: GameEngine<State, PublicState, PrivateState> = {
  meta: { code: 'werewolf', name: 'Ma sói', minPlayers: 6, maxPlayers: 20, rulesVersion: '1.0.0' },
  parseSettings,

  createInitialState({ playerIds, settings }, ctx) {
    const n = playerIds.length;
    if (n < 6 || n > 20) throw new Error('Ma sói cần từ 6 đến 20 người chơi.');
    const parsed = parseSettings(settings) as unknown as Settings;
    const rc = parsed.roles ?? defaultRoles(n);
    checkRoles(rc, n);
    const deck: Role[] = [
      ...Array<Role>(rc.wolf).fill('WOLF'), ...Array<Role>(rc.seer).fill('SEER'),
      ...Array<Role>(rc.guard).fill('GUARD'), ...Array<Role>(rc.witch).fill('WITCH'),
    ];
    while (deck.length < n) deck.push('VILLAGER');
    const dealt = shuffle(deck, ctx.rng);
    const s: State = {
      settings: { ...parsed, roles: rc },
      order: [...playerIds],
      roles: Object.fromEntries(playerIds.map((id, i) => [id, dealt[i]!])),
      alive: Object.fromEntries(playerIds.map((id) => [id, true])),
      phase: 'NIGHT', nightStep: 'MAIN', day: 0, phaseEndsAt: null,
      wolfVotes: {}, seerChecked: false, seerResults: [], guardTarget: null, guardLast: null,
      potions: { heal: true, kill: true }, victimId: null, witchActed: false, witchKillId: null, healed: false,
      skips: [], votes: {}, lastDeaths: [], lastVote: null, log: [], winner: null,
    };
    startNight(s, ctx.now);
    return s;
  },

  validateAction: (s, pid, action) => validate(s, pid, action),
  applyAction: apply,

  getPublicState(s) {
    const over = s.phase === 'GAME_OVER';
    const rc = s.settings.roles!;
    const voting = s.phase === 'VOTING'
      ? { tally: tallyOf(s), abstain: Object.values(s.votes).filter((t) => t === null).length, voted: s.order.filter((id) => id in s.votes) }
      : null;
    return {
      phase: s.phase,
      day: s.day,
      phaseEndsAt: s.phaseEndsAt,
      players: s.order.map((id) => ({ id, alive: !!s.alive[id], revealedRole: over || !s.alive[id] ? s.roles[id]! : null })),
      roleCounts: { ...rc, villager: s.order.length - rc.wolf - rc.seer - rc.guard - rc.witch },
      lastDeaths: s.lastDeaths,
      skipped: s.phase === 'DAY' ? [...s.skips] : [],
      voting,
      lastVote: s.lastVote,
      log: s.log,
      winner: s.winner,
    };
  },

  getPrivateState(s, pid) {
    const role = s.roles[pid];
    if (!role) return null;
    const info = ROLE_INFO[role];
    const canAct = mustAct(s, pid);
    const out: PrivateState = {
      role, roleName: info.name, description: info.description, team: info.team,
      alive: !!s.alive[pid], canAct, acted: !!s.alive[pid] && !canAct && s.phase !== 'GAME_OVER',
    };
    if (s.phase === 'VOTING' && pid in s.votes) out.myVote = s.votes[pid] ?? null;
    if (role === 'WOLF') {
      const teammates = s.order.filter((id) => id !== pid && isWolf(s, id));
      const votes = s.phase === 'NIGHT' ? Object.fromEntries(Object.entries(s.wolfVotes).filter(([w]) => s.alive[w])) : {};
      out.wolves = { teammates, votes };
    }
    if (role === 'SEER') out.seerResults = s.seerResults;
    if (role === 'GUARD') { out.guardLast = s.guardLast; out.guardTarget = s.phase === 'NIGHT' ? s.guardTarget : null; }
    if (role === 'WITCH') {
      const step = s.phase === 'NIGHT' && s.nightStep === 'WITCH';
      out.witch = { heal: s.potions.heal, kill: s.potions.kill, victimId: step ? s.victimId : null, step };
    }
    return out;
  },

  checkOutcome(s): GameOutcome | null {
    if (!s.winner) return null;
    return {
      status: 'WIN',
      winnerIds: s.order.filter((id) => ROLE_INFO[s.roles[id]!].team === s.winner),
      reason: s.winner === 'VILLAGE' ? 'Phe Dân thắng' : 'Phe Sói thắng',
    };
  },

  nextDeadline: (s) => s.phaseEndsAt,

  onTimeout(state, ctx) {
    if (state.phase === 'GAME_OVER') return state;
    const s = structuredClone(state);
    advance(s, ctx.now, true);
    return s;
  },

  onPlayerLeave(state, pid, ctx) {
    if (state.phase === 'GAME_OVER' || !state.alive[pid]) return state;
    const s = structuredClone(state);
    kill(s, pid);
    s.log.push(`${p(pid)} (${ROLE_INFO[s.roles[pid]!].name}) đã rời ván và bị loại.`);
    checkWin(s);
    if (!s.winner) advance(s, ctx.now, false);
    return s;
  },

  chatChannels(s, pid) {
    const role = s.roles[pid];
    if (!role) return s.phase === 'GAME_OVER' ? ['all', 'dead'] : ['dead'];
    if (s.phase === 'GAME_OVER') return ['all', ...(s.alive[pid] ? [] : ['dead'])];
    if (!s.alive[pid]) return ['dead'];
    const ch: string[] = [];
    if (s.phase === 'DAY' || s.phase === 'VOTING') ch.push('all');
    if (role === 'WOLF') ch.push('wolves');
    return ch;
  },
};
