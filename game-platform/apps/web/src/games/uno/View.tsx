// Adapted from uno-game-js (https://github.com/nawawwow/uno-game-js), MIT License, Copyright (c) 2026 ahmadmcer.
// Game Hub: GameTable + Hand + OpponentSeat + ColorPicker merged into one board driven by our server state
// (no Socket.IO, no lobby, no stacking/jump-in/chat/music); all text in Vietnamese.
'use client';
import { useEffect, useRef, useState } from 'react';
import { parseCard, type Color, type UnoEvent, type UnoPrivateState, type UnoPublicState } from '@gp/shared/games/uno/index';
import type { GameViewProps } from '../types';
import { useCountdown } from '@/lib/useCountdown';
import Card, { CardBack, COLOR_NAME, cardLabel } from './Card';
import { sfx } from './sfx';
import styles from './uno.module.css';

const COLOR_ORDER: Record<string, number> = { r: 0, y: 1, g: 2, b: 3, w: 4 };
const VALUE_ORDER: Record<string, number> = { skip: 10, rev: 11, d2: 12, wild: 13, wd4: 14 };
const valueOrder = (v: string) => VALUE_ORDER[v] ?? Number(v);
const PICKER: Color[] = ['r', 'y', 'g', 'b'];
const GLOW: Record<Color, string> = { r: 'glowRed', y: 'glowYellow', g: 'glowGreen', b: 'glowBlue' };
const SWATCH: Record<Color, string> = { r: 'cardRed', y: 'cardYellow', g: 'cardGreen', b: 'cardBlue' };
// A card counts as "just dealt" this long, so re-renders (countdown ticks) don't cancel its deal animation.
const ENTER_FRESH_MS = 1000;

const cx = (...c: (string | null | false | undefined)[]) => c.filter(Boolean).join(' ');


export default function View({ room, myUserId, spectator, publicState, privateState, deadline, clockOffset, sendAction }: GameViewProps<UnoPublicState, UnoPrivateState>) {
  const s = publicState;
  const secs = useCountdown(s?.finished ? null : deadline, clockOffset);
  const [uno, setUno] = useState(false);
  const [wildCard, setWildCard] = useState<string | null>(null);
  const [sound, setSound] = useState(false);
  const dealt = useRef(new Map<string, { delay: number; at: number }>());
  const firstHand = useRef(true);
  const lastKey = useRef<string | null>(null);

  const hand = privateState?.hand ?? [];
  const myTurn = !spectator && !!s && !s.finished && s.turn === myUserId;
  const winner = s?.finished ? (s.players.find((p) => p.handCount === 0) ?? (s.players.length === 1 ? s.players[0] : undefined))?.id : undefined;

  useEffect(() => {
    setSound(sfx.enabled());
    const unlock = () => sfx.unlock();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  // One sound per new server event; the first state after mount stays silent.
  const evKey = s?.top ? `${JSON.stringify(s.lastEvent)}|${s.drawCount}|${s.top}|${s.finished}` : null;
  useEffect(() => {
    if (!evKey || !s) return;
    const prev = lastKey.current;
    lastKey.current = evKey;
    if (prev === null || prev === evKey) return;
    const e = s.lastEvent;
    if (s.finished) return sfx.play(winner === myUserId ? 'win' : 'lose');
    if (e.kind === 'catch') return sfx.play('buzz');
    if (e.kind === 'play') {
      const p = s.players.find((x) => x.id === e.by);
      return sfx.play(p?.handCount === 1 && !s.unoVulnerable.includes(p.id) ? 'uno' : 'play');
    }
    if (e.kind === 'draw' || e.kind === 'timeout') sfx.play('draw');
  }, [evKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (myTurn) sfx.play('turn');
  }, [myTurn]);

  // The UNO call is armed for the next play only.
  useEffect(() => {
    if (!myTurn || hand.length !== 2) setUno(false);
  }, [myTurn, hand.length]);

  if (!s?.top) return <p className={styles.loading}>Đang chia bài…</p>;

  const name = (id?: string | null) => (id === myUserId ? 'Bạn' : room.players.find((p) => p.userId === id)?.displayName ?? 'Người chơi');
  const playable = new Set(privateState?.playable ?? []);
  const inGame = s.players.some((p) => p.id === myUserId);
  const meIdx = s.players.findIndex((p) => p.id === myUserId);
  const opponents = meIdx < 0 ? s.players : [...s.players.slice(meIdx + 1), ...s.players.slice(0, meIdx)];
  const canDraw = myTurn && !s.mayPlayDrawn;
  const vulnerable = inGame && !s.finished ? s.unoVulnerable.filter((id) => id !== myUserId) : [];

  // Deal animation bookkeeping (from uno-game-js Hand.jsx): remember when each card id first appeared.
  const now = Date.now();
  const ids = new Set(hand);
  for (const id of [...dealt.current.keys()]) if (!ids.has(id)) dealt.current.delete(id);
  let batch = 0;
  const sorted = [...hand].sort((a, b) => {
    const x = parseCard(a), y = parseCard(b);
    return COLOR_ORDER[x.color]! - COLOR_ORDER[y.color]! || valueOrder(x.value) - valueOrder(y.value);
  });
  for (const id of sorted) {
    if (!dealt.current.has(id)) dealt.current.set(id, { delay: firstHand.current ? Math.min(batch++ * 60, 480) : batch++ * 160, at: now });
  }
  if (hand.length) firstHand.current = false;

  const play = (cardId: string, color?: Color) => {
    sendAction({ type: 'play', cardId, ...(color ? { color } : {}), ...(uno && hand.length === 2 ? { uno: true } : {}) });
    setUno(false);
    setWildCard(null);
  };
  const clickCard = (id: string) => {
    if (!myTurn || !playable.has(id)) return;
    if (parseCard(id).color === 'w') setWildCard(id);
    else play(id);
  };
  const toggleSound = () => {
    sfx.setEnabled(!sound);
    setSound(!sound);
  };

  let status: string;
  if (s.finished) status = winner === myUserId ? 'Bạn thắng ván này! 🎉' : winner ? `${name(winner)} thắng ván này!` : 'Ván đã kết thúc.';
  else if (myTurn) status = s.mayPlayDrawn ? 'Lượt của bạn — đánh lá vừa rút hoặc giữ lại' : 'Lượt của bạn — đánh một lá hoặc rút bài';
  else status = `Đang chờ ${name(s.turn)}…`;

  return (
    <div className={styles.table}>
      <div className={styles.tableHeader}>
        <span className={cx(styles.direction, s.direction === 1 ? styles.dirCw : styles.dirCcw)} aria-label={s.direction === 1 ? 'Chiều đánh: xuôi' : 'Chiều đánh: ngược'}>
          <span className={styles.dirIcon} aria-hidden>{s.direction === 1 ? '↻' : '↺'}</span>
          <span>{s.direction === 1 ? 'Xuôi chiều' : 'Ngược chiều'}</span>
        </span>
        <button type="button" className={cx(styles.btn, styles.btnGhost, styles.btnSm)} aria-pressed={sound} onClick={toggleSound}
          aria-label={sound ? 'Tắt âm thanh' : 'Bật âm thanh'} title={sound ? 'Tắt âm thanh' : 'Bật âm thanh'}>
          {sound ? '🔊' : '🔇'}
        </button>
      </div>

      <div className={styles.opponents}>
        {opponents.map((p) => (
          <div key={p.id} className={cx(styles.seat, s.turn === p.id && styles.current)}>
            <div className={styles.seatName}>{name(p.id)}</div>
            <div className={styles.seatCards} aria-label={`${p.handCount} lá`}>
              <CardBack small />
              <span key={p.handCount} className={styles.seatCount} aria-hidden>×{p.handCount}</span>
            </div>
            {p.handCount === 1 && <span className={styles.unoBadge}>{s.unoVulnerable.includes(p.id) ? 'Còn 1 lá!' : 'UNO!'}</span>}
          </div>
        ))}
      </div>

      <div className={styles.centerArea}>
        <button type="button" className={cx(styles.pile, styles.drawPile, canDraw && styles.clickable)} disabled={!canDraw}
          onClick={() => sendAction({ type: 'draw' })} aria-label={`Rút bài (còn ${s.drawCount} lá)`}>
          <CardBack />
          <span key={s.drawCount} className={styles.pileCount} aria-hidden>{s.drawCount}</span>
        </button>
        <div className={cx(styles.pile, s.color && styles[GLOW[s.color]])}>
          <div key={s.top} className={styles.playedWrap}>
            <Card id={s.top} />
          </div>
          <span className={styles.colorTag}>
            {s.color ? <><span className={cx(styles.dot, styles[SWATCH[s.color]])} />{COLOR_NAME[s.color]}</> : 'Màu tùy chọn'}
          </span>
        </div>
      </div>

      <div className={cx(styles.statusBar, myTurn && styles.yourTurn)} role="status">
        {status}
        {secs !== null && <span className={cx(styles.timer, secs <= 5 && styles.urgent)}>⏱ {secs}s</span>}
      </div>
      <p className={styles.event} aria-live="polite">{describe(s.lastEvent, name)}</p>

      {inGame && !s.finished && (
        <div className={styles.actionBar}>
          {myTurn && s.mayPlayDrawn && (
            <button type="button" className={cx(styles.btn, styles.btnGhost)} onClick={() => sendAction({ type: 'pass' })}>
              Giữ lá, bỏ lượt
            </button>
          )}
          {myTurn && hand.length === 2 && playable.size > 0 && (
            <button type="button" className={cx(styles.btn, styles.unoBtn, uno && styles.unoOn)} aria-pressed={uno}
              onClick={() => { if (!uno) sfx.play('uno'); setUno(!uno); }}>
              {uno ? 'Đã hô UNO!' : 'UNO!'}
            </button>
          )}
          {vulnerable.map((id) => (
            <button key={id} type="button" className={cx(styles.btn, styles.catchBtn)} onClick={() => sendAction({ type: 'catch', targetId: id })}>
              Bắt {name(id)}!
            </button>
          ))}
        </div>
      )}
      {inGame && s.unoVulnerable.includes(myUserId) && <p className={styles.warn}>Bạn quên hô UNO! Đối thủ có thể bắt bạn.</p>}

      {inGame && (
        <div className={cx(styles.handZone, myTurn && styles.current)}>
          <div className={styles.handLabel}>
            <b>Bạn</b> · {hand.length} lá{myTurn && <span className={styles.yourTurnTag}>Lượt của bạn</span>}
          </div>
          <div className={styles.hand} aria-label="Bài của bạn">
            {sorted.map((id) => {
              const info = dealt.current.get(id)!;
              return (
                <Card key={id} id={id} entering={now - info.at < ENTER_FRESH_MS} enterDelay={info.delay}
                  playable={myTurn && playable.has(id)} dimmed={myTurn} onClick={() => clickCard(id)} />
              );
            })}
          </div>
        </div>
      )}
      {spectator && <p className={styles.event}>Bạn đang xem ván đấu.</p>}

      {wildCard && (
        <div className={styles.overlay} onClick={() => setWildCard(null)}>
          <div className={styles.modal} role="dialog" aria-modal="true" aria-label="Chọn màu" onClick={(e) => e.stopPropagation()}>
            <h2>Chọn màu</h2>
            <div className={styles.colorOptions}>
              {PICKER.map((c) => (
                <button key={c} type="button" className={styles.colorOpt} onClick={() => play(wildCard, c)}>
                  <span className={cx(styles.colorBtn, styles[SWATCH[c]])} aria-hidden />
                  {COLOR_NAME[c]}
                </button>
              ))}
            </div>
            <button type="button" className={cx(styles.btn, styles.btnGhost, styles.btnSm)} onClick={() => setWildCard(null)}>Hủy</button>
          </div>
        </div>
      )}
    </div>
  );
}

function describe(e: UnoEvent, name: (id?: string) => string): string {
  switch (e.kind) {
    case 'start':
      return e.card ? `Lá mở bài: ${cardLabel(e.card)}` : 'Bắt đầu ván';
    case 'play':
      return `${name(e.by)} đánh ${cardLabel(e.card!)}${e.color ? ` → ${COLOR_NAME[e.color].toLowerCase()}` : ''}`;
    case 'draw':
      return e.count ? `${name(e.by)} rút 1 lá` : `${name(e.by)} không rút được (hết bài)`;
    case 'pass':
      return `${name(e.by)} giữ lá và bỏ lượt`;
    case 'catch':
      return `${name(e.by)} bắt UNO ${name(e.target)}: +2 lá`;
    case 'timeout':
      return `${name(e.by)} hết giờ, tự rút và bỏ lượt`;
    case 'leave':
      return `${name(e.by)} rời ván`;
    case 'win':
      return `${name(e.by)} thắng ván`;
    default:
      return '';
  }
}
