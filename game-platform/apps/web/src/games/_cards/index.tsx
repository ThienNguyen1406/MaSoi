'use client';
/** Shared playing-card kit for the card games (Tiến lên, Phỏm, Mậu binh): one card face/back, seats, fan, table. See docs/GAME-UI.md. */
import { Children, isValidElement, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import s from './cards.module.css';

export const ui = s;
export type Suit = 's' | 'c' | 'd' | 'h';
export type Size = 'xs' | 'sm' | 'md';
export type Pos = 'top' | 'left' | 'right' | 'bottom';

// ︎ forces text (not emoji) presentation of the suit glyph
const GLYPH: Record<Suit, string> = { s: '♠︎', c: '♣︎', d: '♦︎', h: '♥︎' };
const SUIT_NAME: Record<Suit, string> = { s: 'bích', c: 'tép', d: 'rô', h: 'cơ' };
const FROM: Record<Pos, string> = { top: s.fromTop!, left: s.fromLeft!, right: s.fromRight!, bottom: s.fromBottom! };

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
export const cardName = (rank: string, suit: Suit) => `${rank} ${SUIT_NAME[suit]}`;
export const glyph = (suit: Suit) => GLYPH[suit];

export interface CardProps {
  rank: string;
  suit: Suit;
  size?: Size;
  selected?: boolean;
  /** soft green bar: card is part of a suggested group */
  hint?: boolean;
  /** soft blue ring: a card you must / may use */
  glow?: boolean;
  locked?: boolean;
  dim?: boolean;
  /** animate in: fly from a seat position, or flip over */
  fly?: Pos;
  flip?: boolean;
  delay?: number;
  label?: string;
  disabled?: boolean;
  onClick?: () => void;
}

export function PlayingCard({ rank, suit, size = 'md', selected, hint, glow, locked, dim, fly, flip, delay, label, disabled, onClick }: CardProps) {
  const red = suit === 'd' || suit === 'h';
  const court = rank === 'J' || rank === 'Q' || rank === 'K';
  const cls = cx(s.card, s[size], red && s.red, selected && s.selected, hint && s.hint, glow && s.glow, locked && s.locked, dim && s.dim,
    fly && s.fly, fly && FROM[fly], flip && s.flip, onClick && s.tap);
  const style = delay ? ({ '--delay': `${delay}ms` } as CSSProperties) : undefined;
  const face = (
    <>
      <span className={s.idx} aria-hidden><b>{rank}</b><i>{GLYPH[suit]}</i></span>
      <span className={cx(s.idx, s.idxB)} aria-hidden><b>{rank}</b><i>{GLYPH[suit]}</i></span>
      {court
        ? <span className={s.court} aria-hidden><b>{rank}</b><i>{GLYPH[suit]}</i></span>
        : <span className={s.pip} aria-hidden>{GLYPH[suit]}</span>}
    </>
  );
  const aria = label ?? `${cardName(rank, suit)}${locked ? ' (đã ăn)' : ''}`;
  return onClick ? (
    <button type="button" className={cls} style={style} aria-label={aria} aria-pressed={!!selected} disabled={disabled}
      onClick={(e) => { e.stopPropagation(); onClick(); }}>{face}</button>
  ) : (
    <span className={cls} style={style} role="img" aria-label={aria}>{face}</span>
  );
}

export function CardBack({ size = 'md' }: { size?: Size }) {
  return <span className={cx(s.card, s.back, s[size])} aria-hidden />;
}

/** A small stack of backs for an opponent's hand. */
export function BackStack({ n, max = 5 }: { n: number; max?: number }) {
  return (
    <span className={s.stack} role="img" aria-label={`${n} lá`}>
      {Array.from({ length: Math.min(n, max) }, (_, i) => <CardBack key={i} size="xs" />)}
      <b>{n}</b>
    </span>
  );
}

/** Overlapping row of cards that always fits its width; arcs like a held hand unless flat. */
export function Fan({ children, size = 'md', flat, label }: { children: ReactNode; size?: Size; flat?: boolean; label?: string }) {
  const items = Children.toArray(children);
  const n = items.length;
  const mid = (n - 1) / 2;
  const maxRot = flat ? 0 : Math.min(9, n * 0.75);
  return (
    <div className={cx(s.fan, s[size], flat && s.flat)} style={{ '--n': n } as CSSProperties} role="group" aria-label={label}>
      {items.map((ch, i) => {
        const t = mid ? (i - mid) / mid : 0;
        const style = { '--rot': `${t * maxRot}deg`, '--arc': `${t * t * maxRot}px` } as CSSProperties;
        return <span key={isValidElement(ch) && ch.key != null ? ch.key : i} className={s.slot} style={style}>{ch}</span>;
      })}
    </div>
  );
}

export function Seat({ name, me, active, out, info, badges, children }: {
  name: string; me?: boolean; active?: boolean; out?: boolean; info?: ReactNode; badges?: ReactNode; children?: ReactNode;
}) {
  return (
    <div className={cx(s.seat, me && s.seatMe, active && s.turn, out && s.out)} aria-current={active ? 'true' : undefined}>
      <div className={s.seatHead}>
        <span className={s.avatar} aria-hidden>{[...name][0]?.toUpperCase()}</span>
        <span className={s.seatName}>{name}</span>
        {active && <span className={s.turnMark} aria-label="đang đến lượt">⏳</span>}
      </div>
      {(info || badges) && <div className={s.seatInfo}>{info}{badges}</div>}
      {children}
    </div>
  );
}

export const Chip = ({ tone, children }: { tone?: 'gold' | 'muted' | 'bad' | 'good'; children: ReactNode }) =>
  <span className={cx(s.chip, tone && s[tone])}>{children}</span>;

export { useCountdown } from '@/lib/useCountdown';

export const Clock = ({ secs, lowAt = 5 }: { secs: number | null; lowAt?: number }) =>
  secs === null ? null : <span className={cx(s.clock, secs <= lowAt && s.low)} aria-label={`Còn ${secs} giây`}>⏱ {secs}s</span>;

/** Place seats around the table: you (or the first player, for spectators) at the bottom, then right, top, left in play order. */
export function placeSeats(ids: string[], myId: string): { bottom: string | null; spots: Partial<Record<Exclude<Pos, 'bottom'>, string>>; posOf: (id: string) => Pos } {
  const start = Math.max(0, ids.indexOf(myId));
  const order = [...ids.slice(start), ...ids.slice(0, start)];
  const others = order.slice(1);
  const layout: Exclude<Pos, 'bottom'>[] = others.length === 1 ? ['top'] : others.length === 2 ? ['right', 'left'] : ['right', 'top', 'left'];
  const spots: Partial<Record<Exclude<Pos, 'bottom'>, string>> = {};
  others.forEach((id, i) => { if (layout[i]) spots[layout[i]!] = id; });
  return { bottom: order[0] ?? null, spots, posOf: (id) => (Object.entries(spots).find(([, v]) => v === id)?.[0] as Pos | undefined) ?? 'bottom' };
}

/** Status line + wooden rail + felt with seat areas. The game's class sets --felt, --felt-deep, --accent, --trim. */
export function Table({ theme, status, top, left, right, center, children }: {
  theme?: string; status?: ReactNode; top?: ReactNode; left?: ReactNode; right?: ReactNode; center?: ReactNode; children?: ReactNode;
}) {
  return (
    <div className={cx(s.wrap, theme)}>
      {status && <div className={s.status} role="status" aria-live="polite">{status}</div>}
      <div className={s.rail}>
        <div className={cx(s.felt, !left && !right && s.wide)}>
          {top && <div className={s.top}>{top}</div>}
          {left && <div className={s.left}>{left}</div>}
          <div className={s.center}>{center}</div>
          {right && <div className={s.right}>{right}</div>}
          {children && <div className={s.bottom}>{children}</div>}
        </div>
      </div>
    </div>
  );
}
