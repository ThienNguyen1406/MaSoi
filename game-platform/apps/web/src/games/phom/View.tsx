'use client';
import { useState } from 'react';
import type { PhomEvent, PhomPrivateState, PhomPublicPlayer, PhomPublicState } from '@gp/shared/games/phom/index';
import type { GameViewProps } from '../types';
import { BackStack, CardBack, Chip, Clock, Fan, PlayingCard, Seat, Table, cardName, cx, glyph, placeSeats, ui, useCountdown, type CardProps, type Suit } from '../_cards';
import styles from './phom.module.css';

const RANK: Record<number, string> = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };
const face = (c: string) => ({ rank: RANK[Number(c.slice(0, -1))] ?? c.slice(0, -1), suit: c.slice(-1) as Suit });
const label = (c: string) => { const f = face(c); return cardName(f.rank, f.suit); };
const short = (c: string) => { const f = face(c); return `${f.rank}${glyph(f.suit)}`; };
const Card = ({ c, ...p }: { c: string } & Omit<CardProps, 'rank' | 'suit'>) => <PlayingCard {...face(c)} {...p} />;
const PHASE: Record<string, string> = { take: 'ăn hoặc bốc', discard: 'đánh một lá', lay: 'hạ phỏm', send: 'gửi bài hoặc đánh lá cuối' };

/** Discards and laid phỏm in front of a seat. */
function Spread({ p }: { p: PhomPublicPlayer }) {
  return (
    <div className={styles.spread}>
      {p.discards.length > 0 && (
        <div className={styles.discards} aria-label="Bài đã đánh">
          {p.discards.map((c) => <Card key={c} c={c} size="xs" />)}
        </div>
      )}
      {p.laid && p.laid.length > 0 && (
        <div className={styles.laid}>
          {p.laid.map((g, i) => (
            <div key={i} className={styles.group} aria-label={`Phỏm ${i + 1}`}>
              {g.map((c) => <Card key={c} c={c} size="xs" />)}
            </div>
          ))}
        </div>
      )}
      {p.eaten.length > 0 && <div className={styles.eaten}>Ăn: {p.eaten.map(short).join(' ')}</div>}
    </div>
  );
}

export default function View({ room, myUserId, spectator, publicState, privateState, deadline, clockOffset, sendAction }: GameViewProps<PhomPublicState, PhomPrivateState>) {
  const s = publicState;
  const secs = useCountdown(s?.finished ? null : deadline, clockOffset);
  const [sel, setSel] = useState<string | null>(null);
  if (!s?.players) return <p>Đang chia bài…</p>;

  const name = (id?: string | null) => (id === myUserId ? 'Bạn' : room.players.find((p) => p.userId === id)?.displayName ?? 'Người chơi');
  const priv = privateState;
  const myTurn = !spectator && !!priv && !s.finished && s.turn === myUserId;
  const inPhom = new Set(priv?.suggestion.flat() ?? []);
  const locked = new Set(priv?.locked ?? []);
  const selected = sel && priv?.hand.includes(sel) ? sel : null;
  const sendFor = selected ? priv?.sendOptions.find((o) => o.card === selected) : undefined;
  const canDiscard = myTurn && !!selected && (s.phase === 'discard' || s.phase === 'send') && !locked.has(selected);
  const { bottom, spots, posOf } = placeSeats(s.players.map((p) => p.id), myUserId);
  const send = (a: unknown) => { sendAction(a); setSel(null); };

  const seat = (id: string | undefined, me = false) => {
    const p = s.players.find((x) => x.id === id);
    if (!p) return null;
    const badges = <>
      {p.chot > 0 && <Chip tone="gold">Ăn chốt ×{p.chot}</Chip>}
      {p.done && <Chip tone="good">Xong</Chip>}
      {p.left && <Chip tone="muted">Đã rời</Chip>}
      {p.laid?.length === 0 && <Chip tone="bad">Móm</Chip>}
    </>;
    return (
      <Seat name={name(p.id)} me={me} active={!s.finished && s.turn === p.id} out={p.left}
        info={<>{!me && <BackStack n={p.handCount} max={3} />}<span>đánh {p.discardCount}/4</span></>} badges={badges}>
        {!me && <Spread p={p} />}
      </Seat>
    );
  };

  const status = s.finished
    ? <b>Hết ván — xem kết quả</b>
    : <>{myTurn ? <b>Lượt của bạn — {PHASE[s.phase]}</b> : <span>Đang chờ <b>{name(s.turn)}</b> {PHASE[s.phase]}…</span>}<Clock secs={secs} /></>;

  const eatHint = myTurn && s.phase === 'take' && !!priv?.canEat;
  const center = s.ranking ? (
    <ol className={styles.ranking} aria-label="Kết quả">
      {s.ranking.map((r) => (
        <li key={r.id} className={r.rank === 1 ? styles.winner : ''}>
          <b>{r.rank === 1 ? '🏆' : r.rank}</b>
          <span className={styles.rname}>{name(r.id)}</span>
          <span>{r.u ? 'Ù!' : r.left ? 'Rời ván' : r.mom ? `Móm · ${r.points} điểm` : `${r.points} điểm`}</span>
        </li>
      ))}
    </ol>
  ) : (
    <>
      <div className={styles.pit}>
        <div className={styles.deck} role="img" aria-label={`Nọc còn ${s.deckCount} lá`}>
          {s.deckCount > 0 ? <CardBack /> : <span className={styles.emptyDeck} />}
          <span className={styles.deckCount}>Nọc {s.deckCount}</span>
        </div>
        {s.lastDiscard && (
          <div className={styles.discardSpot}>
            <Card key={s.lastDiscard.card} c={s.lastDiscard.card} fly={posOf(s.lastDiscard.by)} glow={eatHint} />
            <span className={styles.deckCount}>{s.lastDiscard.final ? 'Lá chốt' : `Của ${name(s.lastDiscard.by)}`}</span>
          </div>
        )}
      </div>
      <p className={ui.note}>{describe(s.event, name)}</p>
    </>
  );

  const me = s.players.find((p) => p.id === bottom);
  let actions: React.ReactNode = null;
  if (myTurn && priv) {
    if (s.phase === 'take') actions = <>
      <button type="button" className={cx(ui.btn, priv.canEat && ui.primary)} disabled={!priv.canEat} onClick={() => send({ type: 'eat' })}>Ăn bài</button>
      <button type="button" className={cx(ui.btn, !priv.canEat && ui.primary)} onClick={() => send({ type: 'draw' })}>Bốc nọc</button>
    </>;
    else if (s.phase === 'lay') actions =
      <button type="button" className={cx(ui.btn, ui.primary)} onClick={() => send({ type: 'lay', groups: priv.suggestion })}>
        Hạ phỏm{priv.suggestion.length === 0 ? ' (móm)' : ''}
      </button>;
    else actions = <>
      <button type="button" className={cx(ui.btn, ui.primary)} disabled={!canDiscard} onClick={() => send({ type: 'discard', card: selected })}>
        Đánh{selected && canDiscard ? ` ${short(selected)}` : ''}
      </button>
      {s.phase === 'send' && (
        <button type="button" className={ui.btn} disabled={!sendFor}
          onClick={() => sendFor && send({ type: 'send', card: sendFor.card, targetId: sendFor.targetId, group: sendFor.group })}>
          Gửi{sendFor ? ` → ${name(sendFor.targetId)}` : ''}
        </button>
      )}
    </>;
  }

  return (
    <Table theme={styles.theme} status={status} top={seat(spots.top)} left={seat(spots.left)} right={seat(spots.right)} center={center}>
      {me && seat(me.id, me.id === myUserId)}
      {me && <Spread p={me} />}
      {priv && !s.finished && (
        <>
          <Fan label="Bài trên tay">
            {priv.hand.map((c) => (
              <Card key={c} c={c} locked={locked.has(c)} hint={inPhom.has(c)} selected={selected === c}
                onClick={() => setSel(selected === c ? null : c)} />
            ))}
          </Fan>
          <p className={styles.legend}>
            <span className={styles.keyHint} aria-hidden /> trong phỏm gợi ý · 🔒 lá đã ăn
          </p>
          {actions && <div className={ui.actions}>{actions}</div>}
          {myTurn && s.phase === 'send' && priv.sendOptions.length > 0 && (
            <p className={ui.note}>Gửi được: {[...new Set(priv.sendOptions.map((o) => label(o.card)))].join(', ')}</p>
          )}
        </>
      )}
      {spectator && <p className={ui.note}>Bạn đang xem ván đấu.</p>}
    </Table>
  );
}

function describe(e: PhomEvent, name: (id?: string) => string): string {
  const c = e.card ? label(e.card) : '';
  switch (e.kind) {
    case 'start': return 'Bắt đầu ván: nhà cái đánh trước';
    case 'eat': return `${name(e.by)} ăn ${c} của ${name(e.target)}${e.chot ? ' (ăn chốt!)' : ''}`;
    case 'draw': return `${name(e.by)} bốc 1 lá`;
    case 'discard': return `${name(e.by)} đánh ${c}`;
    case 'lay': return `${name(e.by)} hạ phỏm`;
    case 'send': return `${name(e.by)} gửi ${c} sang ${name(e.target)}`;
    case 'timeout': return `${name(e.by)} hết giờ, tự đánh ${c}`;
    case 'leave': return `${name(e.by)} rời ván`;
    case 'u': return `${name(e.by)} Ù!`;
    case 'end': return 'Hết ván, tính điểm';
    default: return '';
  }
}
