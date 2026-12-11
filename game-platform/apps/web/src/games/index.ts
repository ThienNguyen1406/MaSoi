'use client';
import dynamic from 'next/dynamic';
import { Component, createElement, type ComponentType, type ReactNode } from 'react';
import type { GameViewProps } from './types';

const boardLoading = () =>
  createElement(
    'div',
    { className: 'sk-board', 'aria-busy': 'true' },
    createElement('p', { className: 'muted small' }, 'Đang tải bàn chơi…'),
    createElement('div', { className: 'sk sk-line' }),
    createElement('div', { className: 'sk sk-block' }),
  );

const dyn = (loader: () => Promise<{ default: ComponentType<GameViewProps> }>) =>
  dynamic(loader, { loading: boardLoading });

const GameNestView = dyn(() => import('./gamenest/View'));
const GameHub24View = dyn(() => import('./gamehub24/View'));

export { GAMENEST_CODES, isGameNestCode } from './gamenest-codes';
import { GAMENEST_CODES } from './gamenest-codes';

const GAMEHUB24_CODES = ['baucua', 'dotsandboxes', 'gunnywars', 'irokaruta', 'maze', 'parabox'];

type PreloadableView = ComponentType<GameViewProps> & { preload?: () => void };

/** Isolates a game board crash or chunk load error and provides a one-click retry without leaving the room. */
export class GameErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { hasError: boolean }> {
  override state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  override componentDidUpdate(prev: { resetKey?: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.hasError) this.setState({ hasError: false });
  }
  override render() {
    if (!this.state.hasError) return this.props.children;
    return createElement(
      'div',
      { className: 'empty-hub', role: 'alert' },
      createElement('h2', null, 'Không tải được bàn chơi'),
      createElement('p', { className: 'muted small' }, 'Mạng yếu hoặc gói giao diện tạm gián đoạn. Ván đấu trên máy chủ vẫn đang được giữ nguyên.'),
      createElement(
        'button',
        { type: 'button', className: 'btn btn-primary', onClick: () => this.setState({ hasError: false }) },
        '↻ Thử tải lại bàn chơi',
      ),
    );
  }
}

/** gameCode -> board component. Each game is lazy-loaded on demand. */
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
