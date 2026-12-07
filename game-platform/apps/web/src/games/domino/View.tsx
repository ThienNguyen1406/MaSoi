'use client';
import { useState, type CSSProperties } from 'react';
import { fits, playable, TILES, type DominoPrivateState, type DominoPublicState, type End } from '@gp/shared/games/domino/index';
import type { GameViewProps } from '../types';
import { Chip, Clock, Seat, Table, cx, ui, useCountdown } from '../_cards';

const tileStyle: CSSProperties = { display: 'inline-flex', gap: 6, padding: '6px 8px', borderRadius: 6, background: '#f6f1e6', color: '#1c1712', fontWeight: 700, border: '2px solid transparent', whiteSpace: 'nowrap' };
const Face = ({ a, b }: { a: number; b: number }) => <><span>{a}</span><span aria-hidden>|</span><span>{b}</span></>;
const row: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'center' };

export default function View({ room, myUserId, spectator, publicState: s, privateState, deadline, clockOffset, sendAction }: GameViewProps<DominoPublicState, DominoPrivateState>) {
  const secs = useCountdown(s?.finished ? null : deadline, clockOffset);
  const [picked, setPicked] = useState<number | null>(null);
  if (!s?.players) return <p>Đang chia quân…</p>;

  const name = (id: string) => (id === myUserId ? 'Bạn' : room.players.find((p) => p.userId === id)?.displayName ?? 'Người chơi');
  const hand = privateState?.hand ?? [];
  const myTurn = !spectator && !s.finished && s.turn === myUserId;
  const can = myTurn ? playable(s, hand) : [];
  const sel = picked !== null && can.includes(picked) ? picked : null;
  const play = (tile: number, end: End) => { sendAction({ type: 'play', tile, end }); setPicked(null); };
  const pick = (tile: number) => {
    const ends = (['left', 'right'] as const).filter((e) => fits(s.line, tile, e));
    if (ends.length === 1 || !s.line.length) play(tile, ends[0]!);
    else setPicked(tile);
  };

  const status = s.finished ? <b>Hết ván</b> : <>{myTurn ? <b>Lượt của bạn</b> : <span>Chờ {name(s.turn ?? '')}…</span>}<Clock secs={secs} /></>;
  const center = (
    <>
      <div style={{ ...row, marginBottom: 8 }}>
        {s.players.filter((p) => p.id !== myUserId).map((p) => (
          <Seat key={p.id} name={name(p.id)} active={s.turn === p.id} out={p.left} info={<span>{p.count} quân</span>} badges={p.left ? <Chip tone="muted">Đã rời</Chip> : null}>
            {p.hand && <div style={row}>{p.hand.map((t) => <span key={t} style={tileStyle}><Face a={TILES[t]![0]} b={TILES[t]![1]} /></span>)}</div>}
          </Seat>
        ))}
      </div>
      <div style={row} role="group" aria-label="Quân trên bàn">
        {s.line.length ? s.line.map((x) => <span key={x.tile} style={tileStyle}><Face a={x.a} b={x.b} /></span>) : <span>Bàn trống</span>}
      </div>
      <p className={ui.note}>Còn {s.boneyard} quân để rút</p>
    </>
  );

  return (
    <Table status={status} center={center}>
      <div style={row} role="group" aria-label="Quân của bạn">
        {hand.map((t) => (
          <button key={t} type="button" disabled={!can.includes(t)} aria-pressed={sel === t} aria-label={`Quân ${TILES[t]![0]} ${TILES[t]![1]}`} onClick={() => pick(t)}
            style={{ ...tileStyle, cursor: can.includes(t) ? 'pointer' : 'default', opacity: myTurn && !can.includes(t) ? 0.45 : 1, borderColor: sel === t ? '#c8342a' : 'transparent' }}>
            <Face a={TILES[t]![0]} b={TILES[t]![1]} />
          </button>
        ))}
      </div>
      {sel !== null && (
        <div className={ui.actions}>
          <button type="button" className={cx(ui.btn, ui.primary)} onClick={() => play(sel, 'left')}>Đánh đầu trái</button>
          <button type="button" className={cx(ui.btn, ui.primary)} onClick={() => play(sel, 'right')}>Đánh đầu phải</button>
        </div>
      )}
      {myTurn && !can.length && (
        <div className={ui.actions}>
          {s.boneyard > 0
            ? <button type="button" className={cx(ui.btn, ui.primary)} onClick={() => sendAction({ type: 'draw' })}>Rút quân</button>
            : <button type="button" className={ui.btn} onClick={() => sendAction({ type: 'pass' })}>Bỏ lượt</button>}
        </div>
      )}
      {spectator && <p className={ui.note}>Bạn đang xem ván đấu.</p>}
    </Table>
  );
}
