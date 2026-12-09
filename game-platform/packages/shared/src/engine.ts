import type { Rng } from './rng';

/**
 * Shared game engine contract (docs/GAME_CONTRACTS.md §1), with two deliberate additions:
 * - `ctx` (time + randomness) is passed in, so engines stay pure and testable.
 * - optional timer / leave / chat hooks the GameRoom DO calls.
 * Engines are pure: no Cloudflare bindings, no I/O, no Math.random, no Date.now. State must be JSON-serializable
 * (the DO persists it with JSON.stringify).
 */
export interface EngineCtx {
  now: number; // epoch ms, server time
  rng: Rng;
}

export interface GameMeta {
  code: string; // 'caro' | 'uno' | 'chess' | 'werewolf'
  name: string; // Vietnamese display name
  minPlayers: number;
  maxPlayers: number;
  rulesVersion: string;
}

export interface GameOutcome {
  status: 'WIN' | 'DRAW';
  winnerIds: string[];
  scores?: Record<string, number>;
  reason: string;
}

export type ValidationResult = { ok: true } | { ok: false; code: string; message: string };

export interface StartInput {
  /** Seated player user IDs in seat order (seat 0 first). */
  playerIds: string[];
  /** Host-chosen settings, already validated with `settingsSchema` (or `{}` when the engine has none). */
  settings: Record<string, unknown>;
  /** Winner of the room's last finished match (may have left since); absent in the room's first match. */
  previousWinnerId?: string;
}

export interface GameEngine<State = any, PublicState = unknown, PrivateState = unknown> {
  meta: GameMeta;
  /** Runtime validation of host settings at room create / settings update. Return the cleaned settings or throw. */
  parseSettings(raw: unknown, playerCount?: number): Record<string, unknown>;
  createInitialState(input: StartInput, ctx: EngineCtx): State;
  /** `action` is untrusted client JSON: validate its shape here (zod) before anything else. Must not mutate state. */
  validateAction(state: State, playerId: string, action: unknown, ctx: EngineCtx): ValidationResult;
  /** Called only after validateAction returned ok. Return a NEW state (do not mutate the input). */
  applyAction(state: State, playerId: string, action: unknown, ctx: EngineCtx): State;
  /** Everything every seat AND spectators may see. Never include hands, roles or hidden choices. */
  getPublicState(state: State): PublicState;
  /** What only `playerId` may see (own hand, own role, wolf teammates...). Return null for spectators/no secrets. */
  getPrivateState(state: State, playerId: string): PrivateState | null;
  checkOutcome(state: State): GameOutcome | null;

  /** Epoch ms of the next server-driven transition (turn clock, night timer), or null. DO arms an alarm for it. */
  nextDeadline?(state: State): number | null;
  /** Called by the DO alarm when `now >= nextDeadline(state)`. Return the new state. */
  onTimeout?(state: State, ctx: EngineCtx): State;
  /** Player left / was removed mid-match (forfeit, auto-skip...). Return the new state. */
  onPlayerLeave?(state: State, playerId: string, ctx: EngineCtx): State;
  /** Chat channels this player may post to and read. Default ['all']. e.g. werewolf: wolves get 'wolves'; dead get 'dead'. */
  chatChannels?(state: State, playerId: string): string[];
}
