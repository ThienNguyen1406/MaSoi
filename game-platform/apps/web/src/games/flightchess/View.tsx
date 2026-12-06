'use client';
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { cellOf, COLORS, GOAL, RING, STABLE, type CaNguaPublic, type Color } from '@gp/shared/games/flightchess/index';
import type { GameViewProps } from '../types';
import { useCountdown } from '@/lib/useCountdown';
import css from './flightchess.module.css';

const NAME: Record<Color, string> = { red: 'Đỏ', blue: 'Xanh dương', green: 'Xanh lá', yellow: 'Vàng' };
// Shape per colour so colour is never the only signal.
const SHAPE: Record<Color, string> = { red: '●', blue: '■', green: '▲', yellow: '◆' };

/**
 * Geometry on a 13×13 grid, drawn for "view seat" at the bottom, rotated 90° clockwise per seat.
 * Seat frame: entry at (12,6), horses run left along the bottom then up the left side (clockwise);
 * progress 47 is (12,7), its home column climbs column 7 (rows 11..6), so the four step-6 cells
 * form a pinwheel around the centre (6,6), which holds the dice.
 */
type P = [number, number];
const rot = ([r, c]: P, t: number): P => {
  for (let i = 0; i < t; i++) [r, c] = [c, 12 - r];
  return [r, c];
};
const BASE: P[] = Array.from({ length: 12 }, (_, k): P => (k <= 6 ? [12, 6 - k] : [12 - (k - 6), 0]));
const turnsFor = (seat: number, view: number) => (seat - view + 4) % 4;
const ringPos = (cell: number, view: number) => rot(BASE[cell % 12]!, turnsFor(Math.floor(cell / 12), view));
const homePos = (seat: number, step: number, view: number) => rot([12 - step, 7], turnsFor(seat, view));
const SLOTS: P[] = [[9, 9], [9, 11], [11, 9], [11, 11]];
const at = ([r, c]: P): CSSProperties => ({ gridRow: r + 1, gridColumn: c + 1 });

function horsePos(seat: number, horse: number, progress: number, view: number): P {
  if (progress === STABLE) return rot(SLOTS[horse]!, turnsFor(seat, view));
  const cell = cellOf(seat, progress);
  return cell !== null ? ringPos(cell, view) : homePos(seat, progress - RING + 1, view);
}

function where(progress: number): string {
  if (progress === STABLE) return 'trong chuồng';
  if (progress === GOAL) return 'về đích';
  return progress < RING ? `ô ${progress + 1}` : `bậc ${progress - RING + 1}`;
}

/** The printed board: never changes for a given view seat. */
function StaticBoard({ view }: { view: number }) {
  const out: ReactNode[] = [];
  for (let n = 0; n < RING; n++) {
    const color = n % 12 === 0 ? COLORS[n / 12]! : null;
    out.push(
      <div key={`r${n}`} className={`${css.cell} ${color ? `${css.entry} ${css[color]}` : ''}`} style={at(ringPos(n, view))}>
        {color && <span aria-hidden>{SHAPE[color]}</span>}
      </div>,
    );
  }
  COLORS.forEach((color, s) => {
    for (let step = 1; step <= 6; step++) {
      out.push(
        <div key={`h${s}-${step}`} className={`${css.cell} ${css.home} ${css[color]}`} style={at(homePos(s, step, view))}>
          <span aria-hidden>{step}</span>
        </div>,
      );
    }
    const a = rot([9, 9], turnsFor(s, view));
    const b = rot([11, 11], turnsFor(s, view));
    out.push(
      <div
        key={`s${s}`}
        className={`${css.stable} ${css[color]}`}
        style={{ gridRow: `${Math.min(a[0], b[0]) + 1} / ${Math.max(a[0], b[0]) + 2}`, gridColumn: `${Math.min(a[1], b[1]) + 1} / ${Math.max(a[1], b[1]) + 2}` }}
        aria-hidden
      >
        <span className={css.stableMark}>{SHAPE[color]}</span>
      </div>,
    );
  });
  return <>{out}</>;
}

const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

/** Tumbles ~600 ms whenever `tick` changes (a new roll), then settles on `value`. */
function Dice({ value, tick }: { value: number | null; tick: unknown }) {
  const [tumble, setTumble] = useState(false);
  useEffect(() => {
    if (tick === null || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setTumble(true);
    const t = setTimeout(() => setTumble(false), 600);
    return () => clearTimeout(t);
  }, [tick]);
  return (
    <div className={`${css.dice} ${tumble ? css.tumble : ''}`} role="img" aria-label={value ? `Xúc xắc: ${value}` : 'Xúc xắc chưa đổ'}>
      {Array.from({ length: 9 }, (_, i) => <i key={i} className={value && PIPS[value]!.includes(i) ? css.pip : undefined} />)}
    </div>
  );
}

function Clock({ deadline, clockOffset }: { deadline: number | null; clockOffset: number }) {
  const secs = useCountdown(deadline, clockOffset);
  if (secs === null) return null;
  return <span className={`${css.timer} ${secs <= 5 ? css.low : ''}`}>⏱ {secs}s</span>;
}

export default function View({ room, myUserId, spectator, publicState, deadline, clockOffset, sendAction }: GameViewProps<CaNguaPublic>) {
  const s = publicState;
  const mySeat = s?.seats ? s.seats.findIndex((x) => x.id === myUserId) : -1;
  const view = Math.max(0, mySeat);
  const board = useMemo(() => <StaticBoard view={view} />, [view]);
  if (!s?.seats) return <p>Đang tải bàn chơi…</p>;

  const name = (id: string | null) => room.players.find((p) => p.userId === id)?.displayName ?? 'Người chơi';
  const isPlayer = !spectator && mySeat >= 0;
  const myTurn = isPlayer && !s.winner && s.turnId === myUserId;
  const canMove = myTurn && s.phase === 'move';
  const move = (horse: number) => sendAction({ type: 'move', horse });

  // Group horses by grid cell so stacks (goal) show one token with a count badge.
  const groups = new Map<string, { pos: P; seat: number; horses: number[] }>();
  s.seats.forEach((seat, si) =>
    seat.horses.forEach((p, h) => {
      const pos = horsePos(si, h, p, view);
      const key = pos.join(',');
      const g = groups.get(key);
      if (g) g.horses.push(h);
      else groups.set(key, { pos, seat: si, horses: [h] });
    }),
  );
  const tokens = [...groups.values()].map(({ pos, seat: si, horses }) => {
    const seat = s.seats[si]!;
    const h = horses.find((x) => canMove && si === mySeat && s.legal.includes(x)) ?? horses[0]!;
    const p = seat.horses[h]!;
    const label = `Ngựa ${h + 1} (${NAME[seat.color].toLowerCase()}), ${where(p)}${horses.length > 1 ? `, ${horses.length} con` : ''}`;
    const legal = canMove && si === mySeat && s.legal.includes(h);
    const cls = `${css.horse} ${css[seat.color]} ${legal ? css.legal : ''} ${seat.left ? css.gone : ''}`;
    const inner = (
      <>
        <span aria-hidden>{SHAPE[seat.color]}</span>
        {horses.length > 1 && <span className={css.count} aria-hidden>{horses.length}</span>}
      </>
    );
    // Key includes the position so a moved horse remounts and plays its short landing motion.
    const key = `${si}-${horses.join('')}-${pos.join(',')}`;
    return legal ? (
      <button key={key} type="button" className={cls} style={at(pos)} aria-label={label} onClick={() => move(h)}>{inner}</button>
    ) : (
      <span key={key} className={cls} style={at(pos)} role="img" aria-label={label}>{inner}</span>
    );
  });

  const last = s.last;
  let note: ReactNode = null;
  if (last?.passed) note = <>{last.playerId === myUserId ? 'Bạn' : name(last.playerId)} đổ {last.dice}: không đi được, mất lượt{last.dice === 6 ? ' (được đổ lại)' : ''}</>;
  else if (last?.kicked?.length) {
    const victims = [...new Set(last.kicked.map((k) => name(k.playerId)))].join(', ');
    note = <>{name(last.playerId)} đá ngựa của {victims}!</>;
  }

  let status: ReactNode;
  if (s.winner) status = <b>{s.winner === myUserId ? 'Bạn thắng!' : `${name(s.winner)} thắng!`}</b>;
  else if (myTurn && s.phase === 'roll') status = <b>Lượt của bạn — đổ xúc xắc</b>;
  else if (myTurn) status = <b>Lượt của bạn — chọn ngựa để đi {s.dice} bước</b>;
  else status = <>Đang chờ <b>{name(s.turnId)}</b>…</>;

  const diceValue = s.dice ?? last?.dice ?? null;
  const tick = s.dice !== null ? `m${s.turnId}${s.dice}` : last?.passed ? last : null;

  return (
    <div className={css.wrap}>
      <ul className={css.seats}>
        {s.seats.map((seat) => {
          const active = !s.winner && s.turnId === seat.id;
          const home = seat.horses.filter((p) => p === GOAL).length;
          return (
            <li key={seat.id} className={`${css.seat} ${active ? css.turn : ''}`}>
              <span className={`${css.swatch} ${css[seat.color]}`} aria-hidden>{SHAPE[seat.color]}</span>
              <span className={css.who}>
                <span className={css.name}>{name(seat.id)}{seat.id === myUserId && <span className={css.tag}> · bạn</span>}</span>
                <span className={css.detail}>{NAME[seat.color]} · về đích {home}/4{seat.left ? ' · đã rời' : ''}</span>
              </span>
              {active && <Clock deadline={deadline} clockOffset={clockOffset} />}
            </li>
          );
        })}
      </ul>

      <div className={css.board} role="group" aria-label="Bàn cờ cá ngựa">
        {board}
        <div className={css.centre}><Dice value={diceValue} tick={tick} /></div>
        {tokens}
      </div>

      <div role="status" aria-live="polite" className={css.status}>{status}</div>
      {note && <p className={css.note}>{note}</p>}

      {myTurn && s.phase === 'roll' && (
        <button type="button" className={css.roll} onClick={() => sendAction({ type: 'roll' })}>🎲 Đổ xúc xắc</button>
      )}
      {canMove && (
        <div className={css.moves}>
          {s.legal.map((h) => (
            <button key={h} type="button" className={css.moveBtn} onClick={() => move(h)}>
              Ngựa {h + 1} · {where(s.seats[mySeat]!.horses[h]!)}
            </button>
          ))}
        </div>
      )}
      {!isPlayer && <p className={css.note}>Bạn đang xem ván đấu.</p>}
    </div>
  );
}
