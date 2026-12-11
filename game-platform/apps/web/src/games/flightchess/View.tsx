'use client';
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { cellOf, COLORS, GOAL, RING, STABLE, type CaNguaPublic, type Color } from '@gp/shared/games/flightchess/index';
import type { GameViewProps } from '../types';
import css from './flightchess.module.css';

const NAME: Record<Color, string> = { red: 'Đỏ', blue: 'Xanh dương', green: 'Xanh lá', yellow: 'Vàng' };

/**
 * Classic Vietnamese 4-arm cross Cờ Cá Ngựa board on a 13×13 coordinate space (cell unit U = 100 / 13 %):
 * - 4 large 5×5 corner stables (rows/cols 0..4 and 8..12) with giant white circular yards.
 * - 48-cell continuous cross ring (12 cells/quadrant): 6 circular nodes on each side of every arm
 *   + 1 climb-entry arrow circle at each arm tip.
 * - 4 tightly-stacked 6-step numbered home climb lanes (1..6) leading into the centre Silver Trophy (6, 6).
 * - Rotated 90° clockwise per seat so the active viewer's seat sits at Bottom-Right (t = 0):
 *     t = 0: Bottom-Right | t = 1: Bottom-Left | t = 2: Top-Left | t = 3: Top-Right.
 */
type P = [number, number];
const U = 100 / 13;

const rot = ([r, c]: P, t: number): P => {
  let rr = r;
  let cc = c;
  for (let i = 0; i < t; i++) [rr, cc] = [cc, 12 - rr];
  return [rr, cc];
};

const BASE_RING: P[] = [
  [12, 5], // 0: Entry dot (solid)
  [11, 5],
  [10, 5], // 2: Star landmark
  [9, 5],
  [8, 5],
  [7, 5],  // 5: Inner corner
  [7, 4],
  [7, 3],
  [7, 2],
  [7, 1],
  [7, 0],
  [6, 0],  // 11: Arm tip — climb-entry arrow for next seat
];

const STABLE_SLOTS: P[] = [
  [9.25, 9.25],
  [9.25, 10.75],
  [10.75, 9.25],
  [10.75, 10.75],
];

const turnsFor = (seat: number, view: number) => (seat - view + 4) % 4;
const ringPos = (cell: number, view: number) => rot(BASE_RING[cell % 12]!, turnsFor(Math.floor(cell / 12), view));
const homePos = (seat: number, step: number, view: number): P => {
  const r = 11.42 - (step - 0.5) * (4.84 / 6);
  return rot([r, 6], turnsFor(seat, view));
};

const pctPos = ([r, c]: P): CSSProperties => ({
  left: `${(c + 0.5) * U}%`,
  top: `${(r + 0.5) * U}%`,
});

function horsePos(seat: number, horse: number, progress: number, view: number): P {
  if (progress === STABLE) return rot(STABLE_SLOTS[horse]!, turnsFor(seat, view));
  const cell = cellOf(seat, progress);
  return cell !== null ? ringPos(cell, view) : homePos(seat, progress - RING + 1, view);
}

function where(progress: number): string {
  if (progress === STABLE) return 'trong chuồng';
  if (progress === GOAL) return 'về đích';
  return progress < RING ? `ô ${progress + 1}` : `bậc ${progress - RING + 1}`;
}

/**
 * Sleek sculpted 2.5D resin horse piece — zero harsh black comic outlines,
 * using color-matched shading, soft white enamel rim, and grounded circular base
 * so it harmonizes naturally with the flat modern 2D board.
 */
function KnightSvg({ color, flip }: { color: Color; flip?: boolean }) {
  const gid = `kn-${color}`;
  return (
    <svg viewBox="0 0 48 56" className={`${css.knightSvg} ${flip ? css.knightFlip : ''}`} aria-hidden>
      <defs>
        <linearGradient id={`${gid}-body`} x1="18%" y1="8%" x2="86%" y2="92%">
          <stop offset="0%" stopColor="var(--piece-hi)" />
          <stop offset="38%" stopColor="var(--piece-main)" />
          <stop offset="100%" stopColor="var(--piece-dark)" />
        </linearGradient>
        <linearGradient id={`${gid}-base`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="var(--piece-main)" />
          <stop offset="100%" stopColor="var(--piece-dark)" />
        </linearGradient>
      </defs>

      {/* Soft ambient ground shadow */}
      <ellipse cx="24" cy="50.5" rx="15.5" ry="4" fill="rgba(20, 26, 40, 0.24)" />

      {/* Grounded enamel base disc with crisp white rim (reads clearly on both white & colored tiles) */}
      <ellipse cx="24" cy="46.5" rx="14.5" ry="5.2" fill="#ffffff" />
      <ellipse cx="24" cy="46.2" rx="12.6" ry="4.1" fill={`url(#${gid}-base)`} />
      <ellipse cx="24" cy="44.8" rx="10.2" ry="2.6" fill="var(--piece-hi)" opacity="0.45" />

      {/* White outer halo behind horse silhouette for crisp figure-ground separation */}
      <path
        d="M15.8 44.8 C15.6 37.2 17.2 31.4 20.6 26.6 C18.2 26.1 14.8 27.6 12.2 28.8 C9.8 29.8 7.8 27.8 8.5 25.2 C9.4 22 12.6 17 16.2 13.6 C17.6 12.2 19 10 19.6 7.4 C20 5.8 22.2 5.6 23.4 7.3 L24.9 9.5 C28.6 9.3 32.2 11.2 34.4 14.6 C36.9 18.6 37.8 24.4 36.4 31.2 C35.4 36.2 33.8 40.8 33.8 44.8 Z"
        fill="#ffffff"
        stroke="#ffffff"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />

      {/* Smooth sculpted horse body */}
      <path
        d="M15.8 44.8 C15.6 37.2 17.2 31.4 20.6 26.6 C18.2 26.1 14.8 27.6 12.2 28.8 C9.8 29.8 7.8 27.8 8.5 25.2 C9.4 22 12.6 17 16.2 13.6 C17.6 12.2 19 10 19.6 7.4 C20 5.8 22.2 5.6 23.4 7.3 L24.9 9.5 C28.6 9.3 32.2 11.2 34.4 14.6 C36.9 18.6 37.8 24.4 36.4 31.2 C35.4 36.2 33.8 40.8 33.8 44.8 Z"
        fill={`url(#${gid}-body)`}
        stroke="var(--piece-dark)"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />

      {/* Soft sculpted mane */}
      <path
        d="M25.8 10.6 C30.2 12.4 33.2 17.6 33.2 24.6 C33.2 30.8 31.4 36.6 30.6 41.8"
        fill="none"
        stroke="var(--piece-dark)"
        strokeWidth="2.8"
        strokeLinecap="round"
        opacity="0.55"
      />

      {/* Soft glossy specular highlight along forehead */}
      <path
        d="M19.8 12.8 C17.2 15.6 14.4 19 12.7 22.2"
        fill="none"
        stroke="#ffffff"
        strokeWidth="2.2"
        strokeLinecap="round"
        opacity="0.62"
      />

      {/* Minimal friendly eye */}
      <circle cx="18.2" cy="17.2" r="1.65" fill="var(--piece-eye)" />
      <circle cx="17.7" cy="16.7" r="0.55" fill="#ffffff" />
    </svg>
  );
}

/** Silver trophy cup at the exact centre of the cross. */
function TrophySvg() {
  return (
    <svg viewBox="0 0 40 40" className={css.trophySvg} aria-hidden>
      <path
        d="M11 8 H29 V15 C29 21 25.2 25 20 25 C14.8 25 11 21 11 15 Z"
        fill="#c6ced6"
        stroke="#7f8994"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M11 11 H7 C7 16 9 19 12 19" fill="none" stroke="#8f99a3" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M29 11 H33 C33 16 31 19 28 19" fill="none" stroke="#8f99a3" strokeWidth="2.2" strokeLinecap="round" />
      <rect x="18" y="25" width="4" height="5" fill="#a2acb6" />
      <path d="M12.5 30 H27.5 L29 34 H11 Z" fill="#a2acb6" stroke="#7f8994" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M15 11 V16.5" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" opacity="0.82" />
    </svg>
  );
}

/** 5-pointed star outline for safe/landmark circles. */
function StarSvg() {
  return (
    <svg viewBox="0 0 24 24" className={css.starSvg} aria-hidden>
      <polygon
        points="12,2.4 14.9,8.4 21.5,9.3 16.7,14 17.9,20.5 12,17.4 6.1,20.5 7.3,14 2.5,9.3 9.1,8.4"
        fill="none"
        stroke="#8d96a0"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Inward triangle arrow inside climb-entry tip circles. */
function ArrowSvg({ deg }: { deg: number }) {
  return (
    <svg viewBox="0 0 24 24" className={css.arrowSvg} style={{ transform: `rotate(${deg}deg)` }} aria-hidden>
      <polygon points="12,4.5 19.5,17.5 4.5,17.5" fill="var(--c)" />
    </svg>
  );
}

/** Human silhouette or robot-head icon for corner HUD and stable badges. */
function PlayerGlyph({ isHuman }: { isHuman: boolean }) {
  return isHuman ? (
    <svg viewBox="0 0 24 24" className={css.avatarSvg} aria-hidden>
      <circle cx="12" cy="8.4" r="4.3" fill="currentColor" />
      <path d="M4.2 20.2 C4.2 15.6 7.7 13.4 12 13.4 C16.3 13.4 19.8 15.6 19.8 20.2 Z" fill="currentColor" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" className={css.avatarSvg} aria-hidden>
      <line x1="12" y1="2.8" x2="12" y2="6.4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="12" cy="2.8" r="1.6" fill="currentColor" />
      <rect x="5" y="6.4" width="14" height="10.2" rx="3" fill="currentColor" />
      <circle cx="9.2" cy="11.5" r="1.45" fill="var(--hud-eye)" />
      <circle cx="14.8" cy="11.5" r="1.45" fill="var(--hud-eye)" />
      <path d="M7 19.6 H17" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

const TOP_PIPS: Record<number, [number, number][]> = {
  1: [[28, 17]],
  2: [[20, 17], [36, 17]],
  3: [[20, 17], [28, 17], [36, 17]],
  4: [[21, 14], [35, 14], [21, 20], [35, 20]],
  5: [[20, 13.5], [36, 13.5], [28, 17], [20, 20.5], [36, 20.5]],
  6: [[20, 13], [28, 13], [36, 13], [20, 21], [28, 21], [36, 21]],
};

/** Isometric 3D white die SVG matching the reference video's HUD dice tray. */
function IsometricDice({ value, tick }: { value: number | null; tick: unknown }) {
  const [tumble, setTumble] = useState(false);
  useEffect(() => {
    if (tick === null || typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setTumble(true);
    const t = setTimeout(() => setTumble(false), 580);
    return () => clearTimeout(t);
  }, [tick]);

  const face = value && value >= 1 && value <= 6 ? value : 5;
  const pips = TOP_PIPS[face]!;

  return (
    <svg
      viewBox="0 0 56 56"
      className={`${css.isoDice} ${tumble ? css.tumble : ''}`}
      role="img"
      aria-label={value ? `Xúc xắc: ${value}` : 'Xúc xắc sẵn sàng'}
    >
      {/* Soft ground shadow */}
      <ellipse cx="28" cy="50" rx="17" ry="4" fill="rgba(16, 12, 32, 0.24)" />
      {/* Top face (shows rolled value) */}
      <polygon
        points="28,6 48,17.5 28,29 8,17.5"
        fill="#ffffff"
        stroke="#d5dde6"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      {/* Left face */}
      <polygon
        points="8,17.5 28,29 28,48.5 8,37"
        fill="#ebf0f5"
        stroke="#cdd6e0"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      {/* Right face */}
      <polygon
        points="48,17.5 28,29 28,48.5 48,37"
        fill="#d5dee8"
        stroke="#bfc9d6"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      {/* Rolled value pips on top face */}
      {pips.map(([cx, cy], idx) => (
        <ellipse key={idx} cx={cx} cy={cy} rx="2.6" ry="1.75" fill="#232c38" />
      ))}
      {/* Decorative side pips */}
      <ellipse cx="14.5" cy="27.5" rx="2" ry="2.4" fill="#3a4656" />
      <ellipse cx="21" cy="39" rx="2" ry="2.4" fill="#3a4656" />
      <ellipse cx="35" cy="39" rx="2" ry="2.4" fill="#3a4656" />
      <ellipse cx="38.5" cy="33" rx="2" ry="2.4" fill="#3a4656" />
      <ellipse cx="42" cy="27.5" rx="2" ry="2.4" fill="#3a4656" />
    </svg>
  );
}

/** Printed classic cross-shaped board: 4 giant corner stables, 48 circular nodes, 4 numbered climb lanes, centre trophy. */
function StaticBoard({ view, seatIsHuman }: { view: number; seatIsHuman: boolean[] }) {
  const out: ReactNode[] = [];

  // 4 large 5×5 corner stables
  COLORS.forEach((color, s) => {
    const t = turnsFor(s, view);
    const left = t === 0 || t === 3 ? `${8 * U}%` : '0%';
    const top = t === 0 || t === 1 ? `${8 * U}%` : '0%';
    const cornerCls = t === 2 ? css.cornerTL : t === 3 ? css.cornerTR : t === 1 ? css.cornerBL : css.cornerBR;
    out.push(
      <div
        key={`stable-${s}`}
        className={`${css.stable} ${css[color]}`}
        style={{ left, top, width: `${5 * U}%`, height: `${5 * U}%` }}
        aria-hidden
      >
        <div className={css.stableCircle} />
        <span className={`${css.stableBadge} ${cornerCls}`}>
          <PlayerGlyph isHuman={Boolean(seatIsHuman[s])} />
        </span>
      </div>,
    );
  });

  // 48 circular outer ring nodes
  for (let n = 0; n < RING; n++) {
    const q = Math.floor(n / 12);
    const stepInQ = n % 12;
    const isEntry = stepInQ === 0;
    const isClimbGate = stepInQ === 11;
    const nextSeat = (q + 1) % 4;
    const nodeColor = isClimbGate ? COLORS[nextSeat]! : COLORS[q]!;
    const isStar = stepInQ === 2;
    const gateDeg = turnsFor(nextSeat, view) * 90;

    out.push(
      <div
        key={`ring-${n}`}
        className={`${css.ringNode} ${css[nodeColor]} ${isEntry ? css.entryNode : ''}`}
        style={pctPos(ringPos(n, view))}
        aria-hidden
      >
        {isStar && <StarSvg />}
        {isClimbGate && <ArrowSvg deg={gateDeg} />}
      </div>,
    );
  }

  // 4 tightly-stacked 6-step numbered home climb lanes
  COLORS.forEach((color, s) => {
    const t = turnsFor(s, view);
    const horizontal = t === 1 || t === 3;
    for (let step = 1; step <= 6; step++) {
      out.push(
        <div
          key={`home-${s}-${step}`}
          className={`${css.homeTile} ${css[color]} ${horizontal ? css.homeHoriz : css.homeVert}`}
          style={pctPos(homePos(s, step, view))}
          aria-hidden
        >
          <span className={css.homeNum}>{step}</span>
        </div>,
      );
    }
  });

  return <>{out}</>;
}

export default function View({ room, myUserId, spectator, publicState, sendAction }: GameViewProps<CaNguaPublic>) {
  const s = publicState;
  const mySeat = s?.seats ? s.seats.findIndex((x) => x.id === myUserId) : -1;
  const view = Math.max(0, mySeat);

  const seatIsHuman = useMemo(
    () => (s?.seats ?? []).map((seat) => seat.id === myUserId || !seat.id.startsWith('bot_')),
    [s?.seats, myUserId],
  );

  const board = useMemo(() => <StaticBoard view={view} seatIsHuman={seatIsHuman} />, [view, seatIsHuman]);

  if (!s?.seats) return <p>Đang tải bàn chơi…</p>;

  const name = (id: string | null) => room.players.find((p) => p.userId === id)?.displayName ?? 'Người chơi';
  const isPlayer = !spectator && mySeat >= 0;
  const myTurn = isPlayer && !s.winner && s.turnId === myUserId;
  const canRoll = myTurn && s.phase === 'roll';
  const canMove = myTurn && s.phase === 'move';
  const move = (horse: number) => sendAction({ type: 'move', horse });
  const roll = () => sendAction({ type: 'roll' });

  // Group horses by exact coordinate so stacks (e.g. goal) display a crisp count badge.
  const groups = new Map<string, { pos: P; seat: number; horses: number[] }>();
  s.seats.forEach((seat, si) =>
    seat.horses.forEach((p, h) => {
      const pos = horsePos(si, h, p, view);
      const key = `${pos[0].toFixed(2)},${pos[1].toFixed(2)}`;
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
    const flip = pos[1] < 6;
    const cls = `${css.horse} ${css[seat.color]} ${legal ? css.legal : ''} ${seat.left ? css.gone : ''}`;
    const inner = (
      <>
        <KnightSvg color={seat.color} flip={flip} />
        {horses.length > 1 && <span className={css.count} aria-hidden>{horses.length}</span>}
      </>
    );
    // Stable key per single horse enables smooth CSS glide transitions when moving!
    const key = horses.length === 1 ? `h-${si}-${horses[0]}` : `stack-${si}-${horses.join('-')}`;
    return legal ? (
      <button key={key} type="button" className={cls} style={pctPos(pos)} aria-label={label} onClick={() => move(h)}>
        {inner}
      </button>
    ) : (
      <span key={key} className={cls} style={pctPos(pos)} role="img" aria-label={label}>
        {inner}
      </span>
    );
  });

  const last = s.last;
  let note: ReactNode = null;
  if (last?.passed) {
    note = (
      <>
        {last.playerId === myUserId ? 'Bạn' : name(last.playerId)} đổ {last.dice}: không đi được, mất lượt
        {last.dice === 6 ? ' (được đổ lại)' : ''}
      </>
    );
  } else if (last?.kicked?.length) {
    const victims = [...new Set(last.kicked.map((k) => name(k.playerId)))].join(', ');
    note = <>{name(last.playerId)} đá ngựa của {victims}!</>;
  }

  let status: ReactNode;
  if (s.winner) status = <b>{s.winner === myUserId ? 'Bạn thắng!' : `${name(s.winner)} thắng!`}</b>;
  else if (canRoll) status = <b>Lượt của bạn — chạm xúc xắc để đổ</b>;
  else if (canMove) status = <b>Lượt của bạn — chọn ngựa đi {s.dice} bước</b>;
  else status = <>Đang chờ <b>{name(s.turnId)}</b>…</>;

  const diceValue = s.dice ?? last?.dice ?? null;
  const tick = s.dice !== null ? `m${s.turnId}${s.dice}` : last?.passed ? last : null;

  const seatAtTurn = (t: number) => {
    const idx = (view + t) % 4;
    return s.seats[idx] ? { seat: s.seats[idx]!, idx } : null;
  };

  const renderHud = (t: number, side: 'left' | 'right') => {
    const entry = seatAtTurn(t);
    if (!entry) return <div className={css.hudSpacer} aria-hidden />;
    const { seat, idx } = entry;
    const active = !s.winner && s.turnId === seat.id;
    const isMe = seat.id === myUserId;
    const isRollHere = active && canRoll && isMe;
    const home = seat.horses.filter((p) => p === GOAL).length;

    const avatar = (
      <div className={css.hudAvatar} title={`${name(seat.id)} (${NAME[seat.color]})`}>
        <PlayerGlyph isHuman={Boolean(seatIsHuman[idx])} />
      </div>
    );

    const tray = (
      <button
        type="button"
        className={`${css.diceTray} ${isRollHere ? css.diceTrayReady : ''}`}
        disabled={!isRollHere}
        onClick={isRollHere ? roll : undefined}
        aria-label={isRollHere ? 'Đổ xúc xắc' : `Khay xúc xắc của ${name(seat.id)}`}
      >
        {active && <IsometricDice value={diceValue} tick={tick} />}
      </button>
    );

    return (
      <div className={`${css.hudCard} ${css[seat.color]} ${active ? css.hudActive : css.hudIdle} ${side === 'right' ? css.hudRight : css.hudLeft}`}>
        <div className={css.hudRowInner}>
          {isRollHere && side === 'right' && <span className={css.turnPointer} aria-hidden>▶</span>}
          <div className={css.hudBody}>
            {side === 'left' ? (
              <>
                {avatar}
                {tray}
              </>
            ) : (
              <>
                {tray}
                {avatar}
              </>
            )}
          </div>
          {isRollHere && side === 'left' && <span className={css.turnPointer} aria-hidden>◀</span>}
        </div>
        <div className={css.hudMeta}>
          <span className={css.hudName}>{name(seat.id)}{isMe ? ' (Bạn)' : ''}</span>
          <span className={css.hudGoal}>{home}/4</span>
        </div>
      </div>
    );
  };

  return (
    <div className={css.stage}>
      <div className={css.hudRow}>
        {renderHud(2, 'left')}
        {renderHud(3, 'right')}
      </div>

      <div className={css.boardFrame}>
        <div className={css.board} role="group" aria-label="Bàn cờ cá ngựa">
          {board}
          <div className={css.centre} style={pctPos([6, 6])} aria-hidden>
            <TrophySvg />
          </div>
          {tokens}
        </div>
      </div>

      <div className={css.hudRow}>
        {renderHud(1, 'left')}
        {renderHud(0, 'right')}
      </div>

      <div className={css.controls}>
        <div role="status" aria-live="polite" className={css.status}>{status}</div>
        {note && <p className={css.note}>{note}</p>}

        {canRoll && (
          <button type="button" className={css.roll} onClick={roll}>
            🎲 Đổ xúc xắc
          </button>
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
    </div>
  );
}
