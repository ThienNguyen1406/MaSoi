'use client';
import { useState } from 'react';
import { beats, comboOf, rankOf, suitOf, type ComboType, type InstantKind, type TienLenPrivateState, type TienLenPublicState } from '@gp/shared/games/tienlen/index';
import type { GameViewProps } from '../types';
import { Chip, Clock, Fan, PlayingCard, Seat, BackStack, Table, cardName, cx, placeSeats, ui, useCountdown, type CardProps, type Pos } from '../_cards';
import styles from './tienlen.module.css';

const RANK = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
const SUIT = ['s', 'c', 'd', 'h'] as const;
const COMBO: Record<ComboType, string> = { single: 'Lẻ', pair: 'Đôi', triple: 'Sám cô', four: 'Tứ quý', straight: 'Sảnh', dstraight: 'Đôi thông' };
const INSTANT: Record<InstantKind, string> = { four2: 'tứ quý heo', sixPairs: '6 đôi', fivePairRun: '5 đôi thông', dragon: 'sảnh rồng' };

const face = (c: number) => ({ rank: RANK[rankOf(c)]!, suit: SUIT[suitOf(c)]! });
const cardLabel = (c: number) => { const f = face(c); return cardName(f.rank, f.suit); };
const Card = ({ c, ...p }: { c: number } & Omit<CardProps, 'rank' | 'suit'>) => <PlayingCard {...face(c)} {...p} />;

export default function View({ room, myUserId, spectator, publicState, privateState, deadline, clockOffset, sendAction }: GameViewProps<TienLenPublicState, TienLenPrivateState>) {
  const s = publicState;
  const secs = useCountdown(s?.finished ? null : deadline, clockOffset);
  const [picked, setPicked] = useState<number[]>([]);
  if (!s?.players) return <p>Đang chia bài…</p>;

  const name = (id?: string | null) => (id === myUserId ? 'Bạn' : room.players.find((p) => p.userId === id)?.displayName ?? 'Người chơi');
  const hand = privateState?.hand ?? [];
  const sel = picked.filter((c) => hand.includes(c)); // drop cards that left the hand
  const myTurn = !spectator && !s.finished && s.turn === myUserId;
  const combo = sel.length ? comboOf(sel) : null;
  const canPlay = myTurn && !!combo && (!s.pile || beats(s.pile.combo, combo)) && (s.mustInclude === null || sel.includes(s.mustInclude));
  const toggle = (c: number) => setPicked(sel.includes(c) ? sel.filter((x) => x !== c) : [...sel, c]);
  const send = (a: unknown) => { sendAction(a); setPicked([]); };
  const { bottom, spots, posOf } = placeSeats(s.players.map((p) => p.id), myUserId);

  const ev = s.lastEvent;
  let event = '';
  if (ev.kind === 'pass') event = `${name(ev.by)} bỏ lượt${ev.auto ? ' (hết giờ)' : ''}`;
  else if (ev.kind === 'reset') event = `Hết vòng — ${name(ev.by)} được đánh tự do`;
  else if (ev.kind === 'leave') event = `${name(ev.by)} đã rời ván`;
  else if (ev.kind === 'start') event = `${name(ev.by)} đánh trước`;

  const status = s.finished
    ? s.instantWin ? <span>🏆 <b>{name(s.instantWin.by)}</b> tới trắng ({INSTANT[s.instantWin.win]})!</span> : <span>🏆 <b>{name(s.ranking[0])}</b> thắng ván này</span>
    : <>{myTurn ? <b>Lượt của bạn — {s.pile ? 'chặn hoặc bỏ lượt' : 'đánh tự do'}</b> : <span>Đang chờ <b>{name(s.turn)}</b>…</span>}<Clock secs={secs} /></>;

  const seat = (id: string | undefined, me = false) => {
    const p = s.players.find((x) => x.id === id);
    if (!p) return null;
    const badge = p.left ? <Chip tone="muted">Đã rời</Chip>
      : p.finishedRank ? <Chip tone="gold">Về thứ {p.finishedRank}</Chip>
      : p.passed ? <Chip tone="muted">Bỏ lượt</Chip> : null;
    return (
      <Seat name={name(p.id)} me={me} active={!s.finished && s.turn === p.id} out={p.left || !!p.finishedRank}
        info={me ? <span>{p.count} lá</span> : <BackStack n={p.count} max={4} />} badges={badge} />
    );
  };
  const pileLen = s.pile && s.pile.combo.len > 2 && s.pile.combo.type !== 'triple' && s.pile.combo.type !== 'four'
    ? ` ${s.pile.combo.type === 'dstraight' ? s.pile.combo.len / 2 : s.pile.combo.len}` : '';
  const from: Pos = s.pile ? posOf(s.pile.by) : 'bottom';

  const center = s.finished ? (
    <div className={styles.result}>
      {s.instantWin && <Fan flat size="sm" label="Bài tới trắng">{s.instantWin.hand.map((c) => <Card key={c} c={c} size="sm" flip />)}</Fan>}
      <ol className={styles.ranking} aria-label="Thứ hạng">
        {s.ranking.map((id, i) => <li key={id} className={i === 0 ? styles.winner : undefined}><b>{i === 0 ? '🏆' : `#${i + 1}`}</b><span>{name(id)}</span></li>)}
      </ol>
      {ev.kind === 'leave' && <p className={ui.note}>Các người chơi khác đã rời ván</p>}
    </div>
  ) : (
    <>
      {s.pile ? (
        <>
          <Fan flat label="Bài trên bàn">{s.pile.cards.map((c, i) => <Card key={c} c={c} fly={from} delay={i * 30} />)}</Fan>
          <p className={styles.caption}>
            {ev.kind === 'play' && ev.chop && <Chip tone="gold">Chặt!</Chip>} {name(s.pile.by)} · {COMBO[s.pile.combo.type]}{pileLen}
          </p>
        </>
      ) : (
        <p className={styles.empty}>Bàn trống — đánh tự do</p>
      )}
      {event && <p className={ui.note}>{event}</p>}
    </>
  );

  return (
    <Table theme={styles.theme} status={status} top={seat(spots.top)} left={seat(spots.left)} right={seat(spots.right)} center={center}>
      {bottom && seat(bottom, bottom === myUserId)}
      {hand.length > 0 && (
        <Fan label="Bài của bạn">
          {hand.map((c) => (
            <Card key={c} c={c} selected={sel.includes(c)} glow={myTurn && c === s.mustInclude && !sel.includes(c)}
              disabled={!!s.finished} onClick={() => toggle(c)} />
          ))}
        </Fan>
      )}
      {hand.length > 0 && !s.finished && (
        <div className={ui.actions}>
          <button type="button" className={cx(ui.btn, ui.primary)} disabled={!canPlay} onClick={() => send({ type: 'play', cards: sel })}>
            Đánh{combo && canPlay ? ` ${COMBO[combo.type].toLowerCase()}` : ''}
          </button>
          <button type="button" className={ui.btn} disabled={!myTurn || !s.pile} onClick={() => send({ type: 'pass' })}>Bỏ lượt</button>
          {sel.length > 0 && <button type="button" className={cx(ui.btn, ui.ghost)} onClick={() => setPicked([])}>Bỏ chọn</button>}
        </div>
      )}
      {myTurn && s.mustInclude !== null && <p className={ui.note}>Lượt đầu: phải đánh kèm lá {cardLabel(s.mustInclude)}</p>}
      {myTurn && sel.length > 0 && !canPlay && <p className={ui.note}>{combo ? 'Bộ này chưa chặn được bài trên bàn' : 'Các lá đã chọn chưa thành bộ'}</p>}
      {spectator && <p className={ui.note}>Bạn đang xem ván đấu.</p>}
    </Table>
  );
}
