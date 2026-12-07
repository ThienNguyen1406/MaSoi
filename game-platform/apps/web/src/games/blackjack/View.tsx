'use client';
import { canHit, canStand, kindOf, rankOf, suitOf, totalOf, type HandKind, type XiDachPrivateState, type XiDachPublicState } from '@gp/shared/games/xidach/index';
import type { GameViewProps } from '../types';
import { BackStack, Chip, Clock, Fan, PlayingCard, Seat, Table, cx, ui, useCountdown } from '../_cards';

const RANK = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUIT = ['s', 'c', 'd', 'h'] as const;
const KIND: Record<HandKind, string> = { xiban: 'Xì bàn', xidach: 'Xì dách', ngulinh: 'Ngũ linh', points: '', bust: 'Quắc' };
const label = (cards: number[]) => KIND[kindOf(cards)] || `${totalOf(cards)} điểm`;
const cards = (hand: number[], size: 'sm' | 'md') => (
  <Fan flat size={size} label="Bài">{hand.map((c) => <PlayingCard key={c} rank={RANK[rankOf(c)]!} suit={SUIT[suitOf(c)]!} size={size} />)}</Fan>
);

export default function View({ room, myUserId, spectator, publicState: s, privateState, deadline, clockOffset, sendAction }: GameViewProps<XiDachPublicState, XiDachPrivateState>) {
  const secs = useCountdown(s?.phase === 'over' ? null : deadline, clockOffset);
  if (!s?.players) return <p>Đang chia bài…</p>;

  const name = (id: string) => (id === myUserId ? 'Bạn' : room.players.find((p) => p.userId === id)?.displayName ?? 'Người chơi');
  const hand = privateState?.hand ?? [];
  const myTurn = !spectator && s.phase === 'play' && s.turn === myUserId;
  const dealer = myUserId === s.dealer;

  const status = (
    <>
      <span>Ván {s.round}/{s.totalRounds} · Cái: <b>{name(s.dealer)}</b> · </span>
      {s.phase === 'over' ? <b>Hết ván</b> : s.phase === 'reveal' ? <span>Lật bài</span> : myTurn ? <b>Lượt của bạn</b> : <span>Chờ {name(s.turn ?? '')}…</span>}
      <Clock secs={secs} />
    </>
  );

  const seats = (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
      {s.players.filter((p) => p.id !== myUserId).map((p) => (
        <Seat key={p.id} name={name(p.id)} active={s.turn === p.id} out={p.left}
          info={<>{p.cards?.length ? <span>{label(p.cards)}</span> : <BackStack n={p.count} />} <span>tỉ số {p.score}</span></>}
          badges={<>{p.id === s.dealer && <Chip tone="gold">Cái</Chip>}{!!p.delta && <Chip tone={p.delta > 0 ? 'good' : 'bad'}>{p.delta > 0 ? '+' : ''}{p.delta}</Chip>}{p.left && <Chip tone="muted">Đã rời</Chip>}</>}>
          {p.cards?.length ? cards(p.cards, 'sm') : null}
        </Seat>
      ))}
    </div>
  );

  const me = s.players.find((p) => p.id === myUserId);
  return (
    <Table status={status} center={seats}>
      {me && <p><b>{dealer ? 'Bạn làm cái' : 'Bài của bạn'}</b>{hand.length > 0 && <> · {label(hand)}</>} · tổng tỉ số {me.score}{!!me.delta && <> ({me.delta > 0 ? '+' : ''}{me.delta})</>}</p>}
      {hand.length > 0 && cards(hand, 'md')}
      {myTurn && (
        <div className={ui.actions}>
          <button type="button" className={cx(ui.btn, ui.primary)} disabled={!canHit(hand)} onClick={() => sendAction({ type: 'hit' })}>Rút</button>
          <button type="button" className={ui.btn} disabled={!canStand(hand, dealer)} onClick={() => sendAction({ type: 'stand' })}>Dằn</button>
        </div>
      )}
      {myTurn && !canStand(hand, dealer) && <p className={ui.note}>Chưa đủ {dealer ? 15 : 16} điểm, phải rút thêm.</p>}
      {spectator && <p className={ui.note}>Bạn đang xem ván đấu.</p>}
    </Table>
  );
}
