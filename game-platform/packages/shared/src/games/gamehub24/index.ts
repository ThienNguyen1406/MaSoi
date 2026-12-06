import type { GameEngine } from '../../engine';
import { baucua } from './baucua';
import { dotsandboxes } from './dotsandboxes';
import { gunnywars } from './gunnywars';
import { irokaruta } from './irokaruta';
import { maze } from './maze';
import { parabox } from './parabox';

/** GameHub24 games adapted to the server-authoritative Game Platform contract. */
export const GAMEHUB24_GAMES: Record<string, GameEngine> = {
  baucua,
  dotsandboxes,
  gunnywars,
  irokaruta,
  maze,
  parabox,
};

export { baucua, BAU_CUA_SYMBOLS } from './baucua';
export type { BauCuaState } from './baucua';
export { dotsandboxes } from './dotsandboxes';
export type { DotsAndBoxesState } from './dotsandboxes';
export { gunnywars } from './gunnywars';
export type { GunnyState } from './gunnywars';
export { irokaruta } from './irokaruta';
export type { IroKarutaState, IroKarutaPublicState, IroKarutaPrivateState, ColorCard, RGB } from './irokaruta';
export { maze } from './maze';
export type { MazeState, MazeDirection } from './maze';
export { parabox } from './parabox';
export type { ParaboxState, ParaboxDirection } from './parabox';

