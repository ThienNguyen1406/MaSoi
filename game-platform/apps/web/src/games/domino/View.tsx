'use client';
import { useState } from 'react';
import { fits, pips, playable, TILES, type DominoPrivateState, type DominoPublicState, type End } from '@gp/shared/games/domino/index';
import type { GameViewProps } from '../types';
import { cx, useCountdown } from '../_cards';
import ds from './domino.module.css';

/** 3x3 pip coordinates for domino values 0..6 (row 0..2, col 0..2). */
const PIP_MAP: Record<number, readonly number[]> = {
  0: [],
  1: [4],
  2: [2, 6],
  3: [2, 4, 6],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function PipHalf({ value }: { value: number }) {
  const dots = PIP_MAP[value] ?? [];
  return (
    <span className={ds.half} data-v={value} aria-hidden>
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className={dots.includes(i) ? ds.pip : ds.pipEmpty} />
      ))}
    </span>
  );
}

function DominoTile({
  a,
  b,
  orientation = 'vertical',
  size = 'md',
  className,
}: {
  a: number;
  b: number;
  orientation?: 'vertical' | 'horizontal';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  return (
    <span
      className={cx(
        ds.tile,
        orientation === 'horizontal' ? ds.tileHoriz : ds.tileVert,
        size === 'sm' && ds.tileSm,
        size === 'lg' && ds.tileLg,
        className,
      )}
    >
      <PipHalf value={a} />
      <span className={ds.divider} aria-hidden />
      <PipHalf value={b} />
    </span>
  );
}

export default function View({
  room,
  myUserId,
  spectator,
  publicState: s,
  privateState,
  deadline,
  clockOffset,
  sendAction,
}: GameViewProps<DominoPublicState, DominoPrivateState>) {
  const secs = useCountdown(s?.finished ? null : deadline, clockOffset);
  const [picked, setPicked] = useState<number | null>(null);

  if (!s?.players) return <p className={ds.loading}>Đang chia quân…</p>;

  const name = (id: string) =>
    id === myUserId ? 'Bạn' : room.players.find((p) => p.userId === id)?.displayName ?? 'Người chơi';

  const hand = privateState?.hand ?? [];
  const myTurn = !spectator && !s.finished && s.turn === myUserId;
  const can = myTurn ? playable(s, hand) : [];
  const sel = picked !== null && can.includes(picked) ? picked : null;
  const needDraw = myTurn && !can.length && s.boneyard > 0;
  const needPass = myTurn && !can.length && s.boneyard === 0;

  const play = (tile: number, end: End) => {
    sendAction({ type: 'play', tile, end });
    setPicked(null);
  };

  const pick = (tile: number) => {
    if (!can.includes(tile)) return;
    if (sel === tile) {
      setPicked(null);
      return;
    }
    const ends = (['left', 'right'] as const).filter((e) => fits(s.line, tile, e));
    if (ends.length === 1 || !s.line.length) play(tile, ends[0]!);
    else setPicked(tile);
  };

  const opponents = s.players.filter((p) => p.id !== myUserId);
  const leftOpen = s.line.length ? s.line[0]!.a : null;
  const rightOpen = s.line.length ? s.line[s.line.length - 1]!.b : null;
  const myPips = pips(hand);

  const canLeft = sel !== null && fits(s.line, sel, 'left');
  const canRight = sel !== null && fits(s.line, sel, 'right');

  return (
    <section className={ds.arena} aria-label="Bàn chơi Domino">
      {/* Top bar: Domino Go-style cream HUD (left) + opponent wood racks (right) */}
      <header className={ds.topBar}>
        <div className={ds.hudPill} role="status" aria-live="polite">
          <span className={ds.modeBadge}>Domino Rút</span>
          <div className={ds.hudRow}>
            <span className={cx(ds.turnText, myTurn && ds.turnMine)}>
              {s.finished ? 'Hết ván' : myTurn ? 'Lượt của bạn' : `Chờ ${name(s.turn ?? '')}…`}
            </span>
            {leftOpen !== null && rightOpen !== null && (
              <span className={ds.hudStat} title="Hai đầu đang mở trên bàn">
                Đầu mở <b>{leftOpen}</b> · <b>{rightOpen}</b>
              </span>
            )}
            {secs !== null && (
              <span className={cx(ds.clockPill, secs <= 5 && ds.clockUrgent)}>⏱ {secs}s</span>
            )}
          </div>
        </div>

        <div className={ds.opponents}>
          {opponents.map((p) => {
            const isTurn = s.turn === p.id && !s.finished;
            const visibleBacks = Math.min(p.count, 10);
            const extra = p.count - visibleBacks;
            return (
              <div
                key={p.id}
                className={cx(ds.oppCard, isTurn && ds.oppActive, p.left && ds.oppLeft)}
              >
                <div className={ds.oppHead}>
                  <span className={ds.oppName}>{name(p.id)}</span>
                  <span className={ds.oppBadge}>
                    {p.left ? 'Đã rời' : `${p.count} quân`}
                  </span>
                </div>
                {p.hand ? (
                  <div className={ds.oppReveal}>
                    {p.hand.map((t) => (
                      <DominoTile key={t} a={TILES[t]![0]} b={TILES[t]![1]} size="sm" />
                    ))}
                  </div>
                ) : (
                  <div className={ds.miniRack} aria-hidden>
                    <div className={ds.miniBacks}>
                      {Array.from({ length: visibleBacks }, (_, i) => (
                        <span key={i} className={ds.miniBack} />
                      ))}
                      {extra > 0 && <span className={ds.miniExtra}>+{extra}</span>}
                    </div>
                    <div className={ds.miniShelf} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </header>

      {/* Main emerald playfield + right-edge circular boneyard */}
      <div className={ds.playfieldWrap}>
        <div className={ds.playfield} role="group" aria-label="Quân trên bàn">
          {s.line.length === 0 ? (
            <div className={ds.emptySlot}>
              <span className={ds.emptyIcon} aria-hidden>🁣</span>
              <span>
                {myTurn && s.opener !== null
                  ? `Chọn quân ${TILES[s.opener]![0]}–${TILES[s.opener]![1]} để mở bàn`
                  : 'Bàn trống — chờ quân mở bàn'}
              </span>
            </div>
          ) : (
            <div className={ds.chain}>
              {canLeft && (
                <button
                  type="button"
                  className={ds.dropSlot}
                  onClick={() => play(sel!, 'left')}
                  aria-label={`Đặt vào đầu trái (${leftOpen})`}
                >
                  <span>← {leftOpen}</span>
                </button>
              )}
              {s.line.map((x) => {
                const isDouble = x.a === x.b;
                return (
                  <DominoTile
                    key={x.tile}
                    a={x.a}
                    b={x.b}
                    orientation={isDouble ? 'vertical' : 'horizontal'}
                    size="md"
                    className={isDouble ? ds.boardDouble : ds.boardTile}
                  />
                );
              })}
              {canRight && (
                <button
                  type="button"
                  className={ds.dropSlot}
                  onClick={() => play(sel!, 'right')}
                  aria-label={`Đặt vào đầu phải (${rightOpen})`}
                >
                  <span>{rightOpen} →</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Right-edge circular Boneyard button (Domino Go signature) */}
        <button
          type="button"
          className={cx(ds.boneyardBtn, needDraw && ds.boneyardPulse)}
          disabled={!needDraw}
          onClick={() => sendAction({ type: 'draw' })}
          aria-label={needDraw ? `Rút quân (còn ${s.boneyard} quân)` : `Kho rút còn ${s.boneyard} quân`}
          title={needDraw ? 'Bấm để rút thêm quân' : `Kho rút còn ${s.boneyard} quân`}
        >
          <span className={ds.boneyardIcon} aria-hidden>
            <span className={ds.boneyardCardA} />
            <span className={ds.boneyardCardB} />
          </span>
          <span className={ds.boneyardCount}>{s.boneyard}</span>
          {needDraw && <span className={ds.boneyardTag}>Rút</span>}
        </button>
      </div>

      {/* Contextual action prompt (choose end or pass) */}
      {(sel !== null || needDraw || needPass || spectator) && (
        <div className={ds.actionBar}>
          {sel !== null && (
            <>
              <span className={ds.actionHint}>Chọn đầu để đặt quân {TILES[sel]![0]}–{TILES[sel]![1]}:</span>
              <button type="button" className={ds.ctaBtn} onClick={() => play(sel, 'left')}>
                ← Đầu trái ({leftOpen})
              </button>
              <button type="button" className={ds.ctaBtn} onClick={() => play(sel, 'right')}>
                Đầu phải ({rightOpen}) →
              </button>
              <button type="button" className={ds.ghostBtn} onClick={() => setPicked(null)}>
                Hủy
              </button>
            </>
          )}
          {needDraw && (
            <button type="button" className={ds.ctaBtn} onClick={() => sendAction({ type: 'draw' })}>
              Rút quân từ kho ({s.boneyard})
            </button>
          )}
          {needPass && (
            <button type="button" className={ds.warnBtn} onClick={() => sendAction({ type: 'pass' })}>
              Không có nước đi — Bỏ lượt
            </button>
          )}
          {spectator && <span className={ds.actionHint}>Bạn đang xem ván đấu.</span>}
        </div>
      )}

      {/* Bottom Honey-Oak Wooden Hand Rack (Domino Go signature) */}
      {!spectator && (
        <div className={ds.rackWrap}>
          <div className={ds.rackMeta}>
            <span>Bài của bạn ({hand.length} quân)</span>
            <span>Tổng {myPips} nút</span>
          </div>
          <div className={ds.woodRack} role="group" aria-label="Quân của bạn">
            <div className={ds.handRow}>
              {hand.map((t) => {
                const playableNow = can.includes(t);
                const isSelected = sel === t;
                const isOpener = myTurn && s.opener === t;
                return (
                  <button
                    key={t}
                    type="button"
                    disabled={!playableNow}
                    aria-pressed={isSelected}
                    aria-label={`Quân ${TILES[t]![0]} ${TILES[t]![1]}`}
                    onClick={() => pick(t)}
                    className={cx(
                      ds.handBtn,
                      playableNow && ds.handPlayable,
                      isSelected && ds.handSelected,
                      isOpener && ds.handOpener,
                      myTurn && !playableNow && ds.handDim,
                    )}
                  >
                    <DominoTile a={TILES[t]![0]} b={TILES[t]![1]} orientation="vertical" size="lg" />
                  </button>
                );
              })}
            </div>
            <div className={ds.woodLedge} aria-hidden />
          </div>
        </div>
      )}
    </section>
  );
}
