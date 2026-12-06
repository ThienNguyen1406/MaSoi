'use client';
import { useEffect, useState } from 'react';
import {
  autoArrange, evaluate, INSTANT, isFoul, sortCards,
  type MaubinhPrivateState, type MaubinhPublicState, type Rows,
} from '@gp/shared/games/maubinh/index';
import type { GameViewProps } from '../types';
import { Chip, Clock, Fan, PlayingCard, Seat, Table, cx, placeSeats, ui, useCountdown, type CardProps, type Suit } from '../_cards';
import styles from './maubinh.module.css';

const face = (id: string) => ({ rank: id[0] === 'T' ? '10' : id[0]!, suit: id[1]!.toLowerCase() as Suit });
const Card = ({ id, ...p }: { id: string } & Omit<CardProps, 'rank' | 'suit'>) => <PlayingCard {...face(id)} {...p} />;
const CAP = [5, 5, 3] as const;
/** Display order: chi 3 (top) first, like the hand is held. */
const ROW_ORDER = [2, 1, 0] as const;
const EMPTY: Rows = [[], [], []];

const handName = (cards: string[], i: number) => (cards.length === CAP[i] ? evaluate(cards).name : '');
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
const sameRows = (a: Rows | null, b: Rows) => !!a && a.every((r, i) => r.join() === b[i]!.join());

export default function View({ room, myUserId, spectator, publicState, privateState, deadline, clockOffset, sendAction }: GameViewProps<MaubinhPublicState, MaubinhPrivateState>) {
  const s = publicState;
  const secs = useCountdown(s?.finished ? null : deadline, clockOffset);
  const [rows, setRows] = useState<Rows>(EMPTY);
  const [sel, setSel] = useState<string[]>([]);
  const hand = privateState?.hand ?? [];
  const handKey = hand.join();

  // new deal (or reload): start from the server's saved arrangement
  useEffect(() => {
    setRows(privateState?.rows ?? EMPTY);
    setSel([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handKey]);

  const placed = new Set(rows.flat());
  const pool = sortCards(hand.filter((c) => !placed.has(c)));
  const full = rows.every((r, i) => r.length === CAP[i]);
  const foul = full && isFoul(rows);
  const done = !!privateState?.done;
  const canPlay = !!s && !spectator && !!privateState && s.phase === 'arrange' && !s.left.includes(myUserId);

  // save a complete arrangement (not "done") so a timeout keeps it instead of auto-arranging
  useEffect(() => {
    if (canPlay && full && !done && !sameRows(privateState?.rows ?? null, rows)) sendAction({ type: 'arrange', rows, done: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canPlay, full, done, rows]);

  if (!s?.players) return <p>Đang chia bài…</p>;

  const name = (id: string) => (id === myUserId ? 'Bạn' : room.players.find((p) => p.userId === id)?.displayName ?? 'Người chơi');
  const toggle = (c: string) => !done && setSel((x) => (x.includes(c) ? x.filter((y) => y !== c) : [...x, c]));
  const fits = (i: 0 | 1 | 2) => sel.length > 0 && rows[i]!.filter((c) => !sel.includes(c)).length + sel.length <= CAP[i];
  const moveTo = (i: 0 | 1 | 2) => {
    if (done || !fits(i)) return;
    const without = rows.map((r) => r.filter((c) => !sel.includes(c))) as Rows;
    without[i] = sortCards([...without[i]!, ...sel]);
    setRows(without);
    setSel([]);
  };
  const toPool = () => {
    setRows(rows.map((r) => r.filter((c) => !sel.includes(c))) as Rows);
    setSel([]);
  };

  const { bottom } = placeSeats(s.players, myUserId);
  const others = s.players.filter((p) => p !== bottom);
  const arranging = s.phase === 'arrange' && !s.finished;
  const seat = (p: string, me = false) => (
    <Seat key={p} name={name(p)} me={me} out={s.left.includes(p)} active={arranging && !s.done.includes(p) && !s.left.includes(p)}
      info={<b className={cx(styles.total, (s.totals[p] ?? 0) < 0 && styles.neg)}>{signed(s.totals[p] ?? 0)} điểm</b>}
      badges={s.left.includes(p) ? <Chip tone="muted">Đã rời</Chip> : arranging ? (s.done.includes(p) ? <Chip tone="good">✓ Xong</Chip> : <Chip>Đang xếp…</Chip>) : null} />
  );

  const r = s.lastResult;
  const showReveal = !!r && (s.phase !== 'arrange' || !canPlay);
  const status = s.finished
    ? <b>🏆 {s.finished.status === 'DRAW' ? 'Hòa — mọi người bằng điểm'
      : `${s.finished.winnerIds.map(name).join(', ')} thắng${s.finished.reason === 'left' ? ' (người khác đã rời)' : ''}`}</b>
    : <><span>Ván <b>{Math.min(s.round, s.rounds)}</b>/{s.rounds} · {s.phase === 'arrange' ? (canPlay && !done ? <b>Xếp bài của bạn</b> : 'Chờ mọi người xếp xong…') : 'So bài'}</span>
      <Clock secs={secs} lowAt={10} /></>;

  // net chi wins for a player on row i, over every opponent
  const chiNet = (p: string, i: number) => r!.pairs.reduce((t, x) => (!x.chi ? t : x.a === p ? t + x.chi[i]! : x.b === p ? t - x.chi[i]! : t), 0);

  const arrange = canPlay && (
    <section className={styles.arrange} aria-label="Xếp bài">
      {privateState?.instant && s.instantWin && (
        <p className={styles.instant}>Mậu binh tới trắng: {INSTANT[privateState.instant].name}! Bấm Xong để ăn trắng.</p>
      )}
      {ROW_ORDER.map((i) => (
        <div key={i} className={cx(styles.row, !done && fits(i) && styles.target)} onClick={() => moveTo(i)}>
          <button type="button" className={styles.rowHead} onClick={(e) => { e.stopPropagation(); moveTo(i); }} disabled={done || !fits(i)}
            aria-label={`Đặt vào chi ${i + 1}`}>
            <b>Chi {i + 1}</b>
            <span>{handName(rows[i]!, i) || `${rows[i]!.length}/${CAP[i]} lá`}</span>
          </button>
          <div className={styles.slots}>
            {rows[i]!.map((c) => <Card key={c} id={c} selected={sel.includes(c)} disabled={done} onClick={() => toggle(c)} />)}
            {Array.from({ length: CAP[i] - rows[i]!.length }, (_, k) => <span key={k} className={styles.slot} />)}
          </div>
        </div>
      ))}
      {foul && <p className={styles.warn} role="alert">⚠ Binh lủng! Chi 1 phải ≥ chi 2 ≥ chi 3 — nếu không sẽ thua mọi chi.</p>}
      {pool.length > 0 && (
        <Fan label="Bài chưa xếp">{pool.map((c) => <Card key={c} id={c} selected={sel.includes(c)} onClick={() => toggle(c)} />)}</Fan>
      )}
      <p className={ui.note}>{done ? 'Đã xong — chờ người khác…' : 'Chạm lá bài để chọn, rồi chạm vào chi để đặt.'}</p>
      <div className={ui.actions}>
        {!done && <>
          <button type="button" className={ui.btn} onClick={() => { setRows(autoArrange(hand)); setSel([]); }} disabled={hand.length !== 13}>Tự xếp</button>
          {sel.some((c) => placed.has(c))
            ? <button type="button" className={cx(ui.btn, ui.ghost)} onClick={toPool}>Bỏ ra</button>
            : <button type="button" className={cx(ui.btn, ui.ghost)} onClick={() => { setRows(EMPTY); setSel([]); }} disabled={!placed.size}>Xếp lại</button>}
        </>}
        <button type="button" className={cx(ui.btn, !done && ui.primary)} disabled={!full} onClick={() => sendAction({ type: 'arrange', rows, done: !done })}>
          {done ? 'Sửa lại' : 'Xong'}
        </button>
      </div>
    </section>
  );

  const order = showReveal ? [...s.players].sort((a, b) => (a === myUserId ? -1 : b === myUserId ? 1 : 0)) : [];
  const reveal = showReveal && r && (
    <section className={styles.reveal} aria-label={`Kết quả ván ${r.round}`}>
      <h3 className={styles.title}>So bài · ván {r.round}</h3>
      {order.map((p, pi) => {
        const pr = r.players[p]!;
        const d = r.delta[p] ?? 0;
        return (
          <div key={p} className={styles.hand}>
            <div className={styles.handHead}>
              <b className={styles.pname}>{name(p)}</b>
              {pr.instant && <Chip tone="gold">{INSTANT[pr.instant].name}</Chip>}
              {pr.forfeit ? <Chip tone="bad">Bỏ cuộc</Chip> : pr.foul && <Chip tone="bad">Binh lủng</Chip>}
              <b className={cx(styles.delta, d < 0 && styles.neg)}>{signed(d)}</b>
            </div>
            {pr.rows && ROW_ORDER.map((i, ri) => {
              const net = chiNet(p, i);
              return (
                <div key={i} className={styles.chi}>
                  <span className={styles.chiLabel}>Chi {i + 1}<small>{handName(pr.rows![i]!, i)}</small></span>
                  <span className={styles.chiCards}>
                    {pr.rows![i]!.map((c, k) => <Card key={c} id={c} size="sm" flip delay={(pi * 3 + ri) * 120 + k * 30} />)}
                  </span>
                  {!pr.instant && !pr.foul && (
                    <span className={cx(styles.net, net > 0 ? styles.win : net < 0 ? styles.lose : '')}
                      aria-label={net > 0 ? `thắng ${net}` : net < 0 ? `thua ${-net}` : 'hòa'}>
                      {net > 0 ? `▲${net}` : net < 0 ? `▼${-net}` : '='}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
      <table className={styles.pairs}>
        <thead><tr><th>Cặp</th><th>Chi 1·2·3</th><th>Điểm</th></tr></thead>
        <tbody>
          {r.pairs.map((x) => (
            <tr key={x.a + x.b}>
              <td>{name(x.a)} – {name(x.b)}</td>
              <td>{x.instant ? 'Tới trắng' : x.chi ? x.chi.map((c) => (c > 0 ? '▲' : c < 0 ? '▼' : '=')).join(' ') : 'Cùng lủng'}{x.sap ? ' · Sập hầm ×2' : ''}</td>
              <td>{signed(x.points)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={ui.note}>▲ người đứng trước thắng chi, ▼ thua. Điểm tính cho người đứng trước.</p>
    </section>
  );

  return (
    <Table theme={styles.theme} status={status} top={others.length ? <>{others.map((p) => seat(p))}</> : undefined}
      center={arrange || reveal || <p className={ui.note}>{spectator ? 'Bạn đang xem ván đấu. Bài chỉ lộ khi so bài.' : 'Đang chờ…'}</p>}>
      {bottom && seat(bottom, bottom === myUserId)}
    </Table>
  );
}
