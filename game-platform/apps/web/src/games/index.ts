'use client';
import dynamic from 'next/dynamic';
import { createElement, type ComponentType } from 'react';
import type { GameViewProps } from './types';

const boardLoading = () => createElement('p', { className: 'muted' }, 'Đang tải bàn chơi…');

const dyn = (loader: () => Promise<{ default: ComponentType<GameViewProps> }>) =>
  dynamic(loader, { loading: boardLoading });

const GameNestView = dyn(() => import('./gamenest/View'));
const GameHub24View = dyn(() => import('./gamehub24/View'));

export { GAMENEST_CODES, isGameNestCode } from './gamenest-codes';
import { GAMENEST_CODES } from './gamenest-codes';

const GAMEHUB24_CODES = ['baucua', 'dotsandboxes', 'gunnywars', 'irokaruta', 'maze', 'parabox'];

type PreloadableView = ComponentType<GameViewProps> & { preload?: () => void };

/** gameCode -> board component. Each file is owned by that game's agent. */
export const GAME_VIEWS: Record<string, ComponentType<GameViewProps>> = {
  blackjack: dyn(() => import('./blackjack/View')),
  domino: dyn(() => import('./domino/View')),
  caro: dyn(() => import('./caro/View')),
  uno: dyn(() => import('./uno/View')),
  chess: dyn(() => import('./chess/View')),
  werewolf: dyn(() => import('./werewolf/View')),
  tienlen: dyn(() => import('./tienlen/View')),
  phom: dyn(() => import('./phom/View')),
  maubinh: dyn(() => import('./maubinh/View')),
  oanquan: dyn(() => import('./oanquan/View')),
  flightchess: dyn(() => import('./flightchess/View')),
  monopoly: dyn(() => import('./monopoly/View')),
  ...Object.fromEntries(GAMENEST_CODES.map((c) => [c, GameNestView])),
  ...Object.fromEntries(GAMEHUB24_CODES.map((c) => [c, GameHub24View])),
};

/** Warm the JS chunk for a game board (e.g. in lobby before start). */
export function prefetchGameView(code: string): void {
  (GAME_VIEWS[code] as PreloadableView | undefined)?.preload?.();
}
