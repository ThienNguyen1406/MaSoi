'use client';
import { useEffect, useRef, useState } from 'react';
import type { GameViewProps } from '../types';

/** Public/private state shapes produced by the GameNest adapter (packages/shared/src/games/gamenest/adapter.ts). */
interface GnPublic { players: string[]; view: unknown }
interface GnPrivate { seat: number; view: unknown }

/**
 * Board for every GameNest game: runs the vendored renderer in a same-origin iframe (/gamenest/play.html)
 * so its global CSS and window globals stay isolated. State goes in, moves come out, via postMessage.
 */
export default function GameNestView({ room, publicState, privateState, deadline, clockOffset, sendAction }: GameViewProps<GnPublic, GnPrivate>) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const posted = useRef<{ view: unknown; key: string }>({ view: undefined, key: '' });
  const send = useRef(sendAction);
  send.current = sendAction;

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== location.origin || ev.source !== frame.current?.contentWindow) return;
      const msg = ev.data as { type?: string; data?: unknown };
      if (msg?.type === 'gn:ready') setReady(true);
      else if (msg?.type === 'gn:move') send.current(msg.data);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    const win = frame.current?.contentWindow;
    if (!ready || !win || !publicState) return;
    const names = new Map(room.players.map((p) => [p.userId, p.displayName]));
    const players = publicState.players.map((id, index) => ({ index, id, name: names.get(id) ?? `Người chơi ${index + 1}` }));
    const seat = privateState ? privateState.seat : -1;
    const view = privateState ? privateState.view : publicState.view;
    // deadline in local epoch ms, for renderers that show a countdown (bridge passes unknown fields through untouched)
    const localDeadline = deadline == null ? null : deadline - clockOffset;
    // Renderers rebuild the whole board per gn:state. A move arrives as public then private state, and presence
    // updates change room.players: post only when what the board shows changed (a new deadline comes with a new view).
    const key = JSON.stringify([seat, players.map((p) => p.name)]);
    if (posted.current.view === view && posted.current.key === key) return;
    posted.current = { view, key };
    win.postMessage({ type: 'gn:state', view, seat, players, deadline: localDeadline }, location.origin);
  }, [ready, publicState, privateState, room.players, deadline, clockOffset]);

  return (
    <iframe
      ref={frame}
      src={`/gamenest/play.html?game=${encodeURIComponent(room.gameCode)}`}
      title="Bàn chơi"
      // Transparent, no box: the board lies on the room page. colorScheme must match the page (dark) or the
      // browser paints an opaque backdrop. Height fills a phone screen under the room bar, capped on desktop.
      style={{
        width: '100%',
        height: 'clamp(460px, calc(100dvh - 150px), 820px)',
        border: 0,
        background: 'transparent',
        colorScheme: 'dark',
        display: 'block',
      }}
    />
  );
}
