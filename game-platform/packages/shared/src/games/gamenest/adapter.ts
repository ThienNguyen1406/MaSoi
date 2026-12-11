import type { EngineCtx, GameEngine, GameOutcome, ValidationResult } from '../../engine';
import { ERRORS_VI } from './errors-vi';

/**
 * Runs a vendored GameNest module (Apache-2.0, see vendor/NOTICE) as a Game Hub engine.
 *
 * GameNest modules mutate a plain state object: createState() -> initGame(state, n) -> handleMove(data, state, seat)
 * returns an error key (string) or nothing; `state.winner` !== null ends the game; playerView(state, seat) hides
 * other seats' secrets. Game Hub stores the GameNest state inside ours and keeps the engine pure:
 * every call works on a clone, and Math.random / Date.now are pointed at ctx.rng / ctx.now for the duration
 * of the call (the module code is synchronous, so nothing else runs in between).
 */
export interface GameNestModule {
  name: string;
  maxPlayers: number;
  minPlayers?: number;
  createState(): Record<string, any>;
  initGame?(state: Record<string, any>, playerCount: number): void;
  handleMove(data: unknown, state: Record<string, any>, seat: number): string | void | undefined | null;
  playerView?(state: Record<string, any>, seat: number): unknown;
  getPhaseDeadline?(state: Record<string, any>): number;
  onTimeout?(state: Record<string, any>): void;
}

export interface GnState {
  players: string[]; // user ids by seat
  gn: Record<string, any>; // the GameNest state
  /** A timeout that did not move the GameNest deadline retries at this time instead of looping. */
  retryAt?: number;
}

export interface GameNestOptions {
  code: string;
  name: string; // Vietnamese display name
  minPlayers?: number;
  maxPlayers?: number;
  rulesVersion?: string;
  /** Clean host settings into GameNest `_options` (default: none allowed). Throw on invalid input. */
  parseSettings?(raw: unknown, playerCount?: number): Record<string, unknown>;
  /** Map a finished GameNest state to an outcome when `winner` is not a plain seat index / -1 draw. */
  outcome?(gn: Record<string, any>, players: string[]): GameOutcome | null;
  /** Seat left mid-game: mutate gn (e.g. fold / eliminate). Default: the DO's forfeit rule. */
  onLeave?(gn: Record<string, any>, seat: number): void;
}

const MAX_U32 = 0x1_0000_0000;

function withCtx<T>(ctx: EngineCtx, fn: () => T): T {
  const random = Math.random;
  const dateNow = Date.now;
  Math.random = () => ctx.rng.int(MAX_U32) / MAX_U32;
  Date.now = () => ctx.now;
  try {
    return fn();
  } finally {
    Math.random = random;
    Date.now = dateNow;
  }
}

const clone = <T>(v: T): T => structuredClone(v);
const finished = (gn: Record<string, any>) => gn.winner !== null && gn.winner !== undefined;

/** Seat-indexed chip / point totals from a finished GameNest state (cumulative preferred). */
export function seatScoresFromGn(gn: Record<string, any>, players: string[]): Record<string, number> | undefined {
  const pick = (key: 'cumulativeScore' | 'chips' | 'scores') =>
    Array.isArray(gn[key]) && gn[key].length >= players.length ? (gn[key] as number[]) : null;
  const arr = pick('cumulativeScore') ?? pick('chips') ?? pick('scores');
  if (!arr) return undefined;
  return Object.fromEntries(players.map((p, i) => [p, Number(arr[i]) || 0]));
}

const withSeatScores = (outcome: GameOutcome, gn: Record<string, any>, players: string[]): GameOutcome => {
  if (outcome.scores) return outcome;
  const scores = seatScoresFromGn(gn, players);
  return scores ? { ...outcome, scores } : outcome;
};

/** Default outcome: winner >= 0 is that seat, -1 is a draw, winners[] lists seats. */
export function defaultOutcome(gn: Record<string, any>, players: string[]): GameOutcome | null {
  if (Array.isArray(gn.winners) && gn.winners.length) {
    const ids = gn.winners.filter((i: unknown) => typeof i === 'number' && i >= 0 && i < players.length).map((i: number) => players[i]!);
    if (ids.length) return withSeatScores({ status: 'WIN', winnerIds: ids, reason: 'game_end' }, gn, players);
  }
  if (!finished(gn)) return null;
  if (typeof gn.winner === 'number' && gn.winner >= 0 && gn.winner < players.length) {
    return withSeatScores({ status: 'WIN', winnerIds: [players[gn.winner]!], reason: 'game_end' }, gn, players);
  }
  return withSeatScores({ status: 'DRAW', winnerIds: [], reason: 'game_end' }, gn, players);
}

const message = (key: string): string => ERRORS_VI[key] ?? 'Nước đi không hợp lệ';

export function fromGameNest(mod: GameNestModule, opts: GameNestOptions): GameEngine<GnState> {
  const minPlayers = opts.minPlayers ?? mod.minPlayers ?? 2;
  const maxPlayers = opts.maxPlayers ?? mod.maxPlayers;
  const seatOf = (s: GnState, playerId: string) => s.players.indexOf(playerId);

  const run = (s: GnState, playerId: string, action: unknown, ctx: EngineCtx): { next?: GnState; error?: ValidationResult } => {
    const seat = seatOf(s, playerId);
    if (seat < 0) return { error: { ok: false, code: 'NOT_A_PLAYER', message: 'Bạn không ngồi trong ván này' } };
    if (finished(s.gn)) return { error: { ok: false, code: 'GAME_OVER', message: 'Ván đã kết thúc' } };
    if (action === null || typeof action !== 'object' || Array.isArray(action)) {
      return { error: { ok: false, code: 'BAD_ACTION', message: 'Hành động không hợp lệ' } };
    }
    const next = clone(s);
    let err: unknown;
    try {
      err = withCtx(ctx, () => mod.handleMove(clone(action), next.gn, seat));
    } catch {
      return { error: { ok: false, code: 'BAD_ACTION', message: 'Hành động không hợp lệ' } };
    }
    if (typeof err === 'string' && err) return { error: { ok: false, code: err, message: message(err) } };
    return { next };
  };

  return {
    meta: { code: opts.code, name: opts.name, minPlayers, maxPlayers, rulesVersion: opts.rulesVersion ?? 'gamenest-2088a9d' },
    parseSettings: (raw, n) => (opts.parseSettings ? opts.parseSettings(raw, n) : {}),

    createInitialState({ playerIds, settings }, ctx) {
      return withCtx(ctx, () => {
        const gn = mod.createState();
        gn._playerCount = playerIds.length;
        gn._realPlayerCount = playerIds.length;
        gn._hasBots = false;
        gn._options = { ...settings };
        gn._lang = 'vi';
        mod.initGame?.(gn, playerIds.length);
        return { players: [...playerIds], gn };
      });
    },

    validateAction: (s, playerId, action, ctx) => run(s, playerId, action, ctx).error ?? { ok: true },
    applyAction(s, playerId, action, ctx) {
      const r = run(s, playerId, action, ctx);
      if (!r.next) throw new Error('applyAction called with an invalid action');
      return r.next;
    },

    // Spectators: the view of a non-seat. A view that throws returns null so hidden info never leaks.
    getPublicState(s) {
      const view = (() => {
        if (!mod.playerView) return s.gn;
        try { return mod.playerView(s.gn, -1); } catch { return null; }
      })();
      return { players: s.players, view };
    },
    getPrivateState(s, playerId) {
      const seat = seatOf(s, playerId);
      if (seat < 0) return null;
      try {
        return { seat, view: mod.playerView ? mod.playerView(s.gn, seat) : s.gn };
      } catch {
        return null;
      }
    },

    checkOutcome: (s) => (opts.outcome ? opts.outcome(s.gn, s.players) : defaultOutcome(s.gn, s.players)),

    ...(mod.getPhaseDeadline && mod.onTimeout
      ? {
          nextDeadline(s: GnState) {
            const d = finished(s.gn) ? 0 : mod.getPhaseDeadline!(s.gn) || 0;
            if (!d) return null;
            return s.retryAt && d < s.retryAt ? s.retryAt : d;
          },
          onTimeout(s: GnState, ctx: EngineCtx) {
            const next = clone(s);
            const before = mod.getPhaseDeadline!(s.gn) || 0;
            if (before > ctx.now) return s; // early alarm
            withCtx(ctx, () => mod.onTimeout!(next.gn));
            if ((mod.getPhaseDeadline!(next.gn) || 0) === before) next.retryAt = ctx.now + 1000;
            else delete next.retryAt;
            return next;
          },
        }
      : {}),

    ...(opts.onLeave
      ? {
          onPlayerLeave(s: GnState, playerId: string, ctx: EngineCtx) {
            const seat = seatOf(s, playerId);
            if (seat < 0 || finished(s.gn)) return s;
            const next = clone(s);
            withCtx(ctx, () => opts.onLeave!(next.gn, seat));
            return next;
          },
        }
      : {}),
  };
}
