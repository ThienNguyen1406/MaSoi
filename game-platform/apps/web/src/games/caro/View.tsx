'use client';
import { useEffect, useRef, useState } from 'react';
import type { CaroPublicState } from '@gp/shared/games/caro/index';
import type { GameViewProps } from '../types';
import { useCountdown } from '@/lib/useCountdown';
import css from './caro.module.css';

const REASON: Record<string, string> = {
  five_in_row: '5 quân liên tiếp',
  board_full: 'bàn cờ đã đầy',
  resign: 'đối thủ đầu hàng',
  timeout: 'đối thủ hết giờ',
  left: 'đối thủ rời phòng',
};


/** Hand-drawn X / O; a small per-cell tilt so no two marks look stamped. */
function Mark({ m, seed = 0, className = '' }: { m: 'x' | 'o'; seed?: number; className?: string }) {
  const tilt = ((seed * 37) % 13) - 6;
  return (
    <svg viewBox="0 0 100 100" aria-hidden className={`${css.mark} ${m === 'x' ? css.mx : css.mo} ${className}`} style={{ transform: `rotate(${tilt}deg)` }}>
      {m === 'x' ? (
        <>
          <path pathLength={1} d="M23 21 Q47 46 78 80" />
          <path pathLength={1} d="M77 22 Q50 48 22 78" />
        </>
      ) : (
        <path pathLength={1} d="M52 19 C73 18 83 34 82 51 C81 70 66 83 48 82 C29 81 18 67 19 49 C20 31 33 20 58 21" />
      )}
    </svg>
  );
}

export default function View({ room, myUserId, spectator, publicState, deadline, clockOffset, sendAction }: GameViewProps<CaroPublicState>) {
  const s = publicState;
  const secs = useCountdown(s?.finished ? null : deadline, clockOffset);
  const [zoom, setZoom] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  // Zooming in on a phone: centre the view on the last move (or the middle).
  useEffect(() => {
    const el = scroller.current;
    if (!zoom || !el || !s?.board) return;
    const [x, y] = s.lastMove ?? [s.size / 2, s.size / 2];
    const cell = el.scrollWidth / s.size;
    el.scrollTo({ left: (x + 0.5) * cell - el.clientWidth / 2, top: (y + 0.5) * cell - el.clientHeight / 2 });
  }, [zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!s?.board) return <p>Đang tải bàn cờ…</p>;

  const name = (id: string | null) => room.players.find((p) => p.userId === id)?.displayName ?? 'Người chơi';
  const mark = (id: string | null) => (id === s.players[0] ? 'x' : 'o') as 'x' | 'o';
  const isPlayer = !spectator && s.players.includes(myUserId);
  const myTurn = isPlayer && !s.finished && s.turn === myUserId;
  const last = s.lastMove ? s.lastMove[1] * s.size + s.lastMove[0] : -1;
  const [bottomId, topId] = isPlayer && myUserId === s.players[1] ? [s.players[1], s.players[0]] : [s.players[0], s.players[1]];
  const ink = (id: string | null) => ({ color: mark(id) === 'x' ? 'var(--x)' : 'var(--o)' });

  let status: React.ReactNode;
  if (s.finished) {
    const w = s.finished.winnerIds[0] ?? null;
    status = s.finished.status === 'DRAW'
      ? 'Hòa — bàn cờ đã đầy'
      : <><b style={ink(w)}>{w === myUserId ? 'Bạn' : name(w)}</b> thắng — {REASON[s.finished.reason] ?? s.finished.reason}</>;
  } else {
    status = myTurn ? <b>Lượt của bạn — đánh một nước</b> : <>Đang chờ <b style={ink(s.turn)}>{name(s.turn)}</b>…</>;
  }

  const seat = (id: string, posClass?: string) => {
    const active = !s.finished && s.turn === id;
    return (
      <div className={`${css.seat} ${posClass ?? ''} ${active ? css.turn : ''}`}>
        <span className={css.seatMark}><Mark m={mark(id)} /></span>
        <span className={css.name}>{name(id)}</span>
        {id === myUserId && <span className={css.you}>bạn</span>}
        {active && secs !== null && <span className={`${css.timer} ${secs <= 5 ? css.low : ''}`}>⏱ {secs}s</span>}
      </div>
    );
  };

  const win = s.winLine;
  const myMark = mark(myUserId);

  return (
    <div className={css.wrap} style={{ '--n': s.size } as React.CSSProperties}>
      {seat(topId, css.topSeat)}
      <div role="status" aria-live="polite" className={css.status}>{status}</div>
      <div ref={scroller} className={`${css.scroller} ${zoom ? css.zoomed : ''}`}>
        <div role="grid" aria-label="Bàn cờ caro" className={css.board}>
          {Array.from(s.board, (c, i) => {
            const x = i % s.size, y = Math.floor(i / s.size);
            const empty = c === '.';
            const open = myTurn && empty;
            return (
              <button
                key={i}
                type="button"
                className={`${css.cell} ${open ? css.open : ''} ${i === last ? css.last : ''}`}
                aria-label={`Ô ${x + 1},${y + 1}${empty ? '' : ` ${c.toUpperCase()}`}${i === last ? ', nước vừa đi' : ''}`}
                disabled={!open}
                onClick={() => sendAction({ type: 'place', x, y })}
              >
                {empty
                  ? open && <Mark m={myMark} seed={i} className={css.ghost} />
                  : <Mark m={c as 'x' | 'o'} seed={i} className={i === last ? css.fresh : ''} />}
              </button>
            );
          })}
          {win && win.length > 1 && (
            <svg className={css.strike} viewBox={`0 0 ${s.size} ${s.size}`} preserveAspectRatio="none" aria-hidden>
              <line
                pathLength={1}
                x1={win[0]![0] + 0.5} y1={win[0]![1] + 0.5}
                x2={win[win.length - 1]![0] + 0.5} y2={win[win.length - 1]![1] + 0.5}
                stroke={s.board[win[0]![1] * s.size + win[0]![0]] === 'x' ? 'var(--x)' : 'var(--o)'}
              />
            </svg>
          )}
        </div>
      </div>
      {seat(bottomId, css.bottomSeat)}
      <div className={css.tools}>
        <button type="button" className={`${css.btn} ${css.zoomBtn}`} aria-pressed={zoom} onClick={() => setZoom(!zoom)}>
          {zoom ? '⤡ Thu vừa màn hình' : '⤢ Phóng to bàn cờ'}
        </button>
        {isPlayer && !s.finished && (
          <button
            type="button"
            className={`${css.btn} ${css.danger}`}
            onClick={() => { if (confirm('Bạn chắc chắn muốn đầu hàng?')) sendAction({ type: 'resign' }); }}
          >
            Đầu hàng
          </button>
        )}
      </div>
      {spectator && <p className={css.note}>Bạn đang xem ván đấu.</p>}
    </div>
  );
}
