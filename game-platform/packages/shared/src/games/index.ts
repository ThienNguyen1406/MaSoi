import type { GameEngine } from '../engine';
import { caro } from './caro/index';
import { uno } from './uno/index';
import { chess } from './chess/index';
import { werewolf } from './werewolf/index';
import { tienlen } from './tienlen/index';
import { phom } from './phom/index';
import { maubinh } from './maubinh/index';
import { oanquan } from './oanquan/index';
import { flightchess } from './flightchess/index';
import { xidach } from './xidach/index';
import { domino } from './domino/index';
import { monopoly } from './monopoly/index';
import { GAMENEST_GAMES } from './gamenest/index';
import { GAMEHUB24_GAMES } from './gamehub24/index';

export const GAMES: Record<string, GameEngine> = {
  caro, uno, chess, werewolf, tienlen, phom, maubinh, oanquan, flightchess, domino, blackjack: xidach, monopoly,
  ...GAMENEST_GAMES,
  ...GAMEHUB24_GAMES,
};

export function getEngine(code: string): GameEngine | undefined {
  return Object.hasOwn(GAMES, code) ? GAMES[code] : undefined;
}
