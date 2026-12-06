'use client';
import { useEffect, useMemo, useState } from 'react';
import type { OanQuanPublicState, SowStep } from '@gp/shared/games/oanquan/index';
import type { GameViewProps } from '../types';
import { useCountdown } from '@/lib/useCountdown';
import css from './oanquan.module.css';

const REASON: Record<string, string> = {
  quan_gone: 'hết quan, thu dân',
  no_stones: 'không đủ sỏi để rải',
  timeout: 'hết giờ',
  left: 'đối thủ rời phòng',
};


interface Frame { dan: number[]; quanStone: [boolean, boolean]; at: number | null; hand: number }

/** Replay the last move's steps from the board before it, one frame per step. */
function buildFrames(lm: NonNullable<OanQuanPublicState['lastMove']>): Frame[] {
  let f: Frame = { dan: lm.before.dan.slice(), quanStone: [...lm.before.quanStone], at: lm.pit, hand: 0 };
  const out: Frame[] = [f];
  for (const st of lm.steps as SowStep[]) {
    f = { ...f, dan: f.dan.slice(), quanStone: [...f.quanStone] };
    if (st.t === 'pick') { f.dan[st.at] = 0; f.hand = st.n; f.at = st.at; }
    else if (st.t === 'drop') { f.dan[st.at]!++; f.hand--; f.at = st.at; }
    else if (st.t === 'capture') { f.dan[st.at] = 0; if (st.quan) f.quanStone[st.at === 0 ? 0 : 1] = false; f.at = st.at; }
    else { const b = st.seat === 0 ? 1 : 7; for (let k = 0; k < 5; k++) f.dan[b + k] = 1; f.at = null; }
    out.push(f);
  }
  return out;
}

function useReplay(lm: OanQuanPublicState['lastMove'] | undefined) {
  const key = lm ? `${lm.seat}-${lm.pit}-${lm.dir}-${lm.steps.length}-${lm.before.dan.join(',')}` : '';
  const frames = useMemo(() => (lm ? buildFrames(lm) : []), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const [i, setI] = useState(Infinity);
  useEffect(() => {
    if (!frames.length || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setI(Infinity); return; }
    setI(0);
    const ms = Math.min(260, 7000 / frames.length); // long relay moves speed up, capped at ~7 s
    let k = 0;
    const t = setInterval(() => { k++; setI(k); if (k >= frames.length) clearInterval(t); }, ms);
    return () => clearInterval(t);
  }, [frames]);
  return i < frames.length ? frames[i]! : null;
}

/** Stable pseudo-random in [0,1) for (pit, pebble, channel): pebbles never jump when a count changes. */
const rnd = (a: number, b: number, c: number) => {
  let h = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 7, 0x85ebca77) ^ Math.imul(c + 3, 0xc2b2ae3d);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};

/** Pebbles scattered in a loose heap: sunflower spiral + per-pebble jitter, size, tilt and colour. */
function Pebbles({ n, seed, max = 16, spread = 34 }: { n: number; seed: number; max?: number; spread?: number }) {
  return (
    <span className={css.pebbles} aria-hidden>
      {Array.from({ length: Math.min(n, max) }, (_, k) => {
        const r = spread * Math.sqrt((k + 0.6) / max) + (rnd(seed, k, 0) - 0.5) * 8;
        const a = k * 2.39996 + rnd(seed, k, 1) * 0.9;
        const style = {
          left: `${50 + r * Math.cos(a)}%`,
          top: `${50 + r * Math.sin(a) * 0.9}%`,
          transform: `translate(-50%, -50%) rotate(${Math.round(rnd(seed, k, 2) * 180)}deg) scale(${(0.85 + rnd(seed, k, 3) * 0.3).toFixed(2)})`,
        };
        return <i key={k} className={css[`p${Math.floor(rnd(seed, k, 4) * 3)}`]} style={style} />;
      })}
    </span>
  );
}

export default function View({ room, myUserId, spectator, publicState, deadline, clockOffset, sendAction }: GameViewProps<OanQuanPublicState>) {
  const s = publicState;
  const secs = useCountdown(s?.finished ? null : deadline, clockOffset);
  const frame = useReplay(s?.lastMove);
  const [sel, setSel] = useState<number | null>(null);
  useEffect(() => setSel(null), [s?.turn, s?.lastMove]);
  if (!s?.dan) return <p>Đang tải bàn chơi…</p>;

  const name = (id: string | null) => room.players.find((p) => p.userId === id)?.displayName ?? 'Người chơi';
  const mySeat = Math.max(0, s.players.indexOf(myUserId));
  const isPlayer = !spectator && s.players.includes(myUserId);
  const myTurn = isPlayer && !s.finished && s.turn === myUserId;
  const dan = frame?.dan ?? s.dan;
  const quanStone = frame?.quanStone ?? s.quanStone;
  const hot = frame?.at ?? null;
  const hand = (i: number) => frame && hot === i && frame.hand > 0 && <span className={css.hand} aria-hidden>✋ {frame.hand}</span>;

  // My row at the bottom, left to right = increasing index ("Sang phải" = +1 for both seats).
  const myBase = mySeat === 0 ? 1 : 7, oppBase = mySeat === 0 ? 7 : 1;
  const bottom = [0, 1, 2, 3, 4].map((k) => myBase + k);
  const top = [4, 3, 2, 1, 0].map((k) => oppBase + k);
  const [leftQ, rightQ] = mySeat === 0 ? [0, 6] : [6, 0];

  const square = (i: number) => {
    const mine = bottom.includes(i);
    const can = myTurn && mine && s.dan[i]! > 0 && !frame;
    return (
      <button
        key={i}
        type="button"
        className={`${css.sq} ${sel === i ? css.sel : ''} ${hot === i ? css.hot : ''} ${can ? css.can : ''}`}
        disabled={!can}
        aria-pressed={sel === i}
        aria-label={`Ô ${mine ? 'của bạn' : 'đối thủ'}, ${dan[i]} sỏi`}
        onClick={() => setSel(sel === i ? null : i)}
      >
        <Pebbles n={dan[i]!} seed={i} />
        {dan[i]! > 0 && <span className={css.n}>{dan[i]}</span>}
        {hand(i)}
      </button>
    );
  };
  const quan = (i: number, side: 'l' | 'r') => {
    const stone = quanStone[i === 0 ? 0 : 1];
    return (
      <div className={`${css.quan} ${css[side]} ${hot === i ? css.hot : ''}`} role="img" aria-label={`Ô quan, ${stone ? 'còn quan, ' : 'mất quan, '}${dan[i]} dân`}>
        {stone && <span className={css.quanStone} aria-hidden />}
        <span className={css.quanPebbles}><Pebbles n={dan[i]!} seed={i + 20} max={10} spread={30} /></span>
        {dan[i]! > 0 && <span className={css.n}>{dan[i]}</span>}
        {hand(i)}
      </div>
    );
  };

  const seat = (seatNo: number, posClass?: string) => {
    const c = s.captured[seatNo]!;
    const id = s.players[seatNo]!;
    const active = !s.finished && s.turn === id;
    return (
      <div className={`${css.seat} ${posClass ?? ''} ${active ? css.turn : ''}`}>
        <div className={css.bowl} aria-hidden>
          <span className={css.bowlIn}>
            <Pebbles n={c.dan} seed={40 + seatNo} max={18} spread={36} />
            {Array.from({ length: Math.min(c.quan, 2) }, (_, k) => <i key={k} className={css.bowlQuan} style={{ left: `${36 + k * 26}%` }} />)}
          </span>
        </div>
        <div className={css.who}>
          <span className={css.name}>{name(id)}{id === myUserId && <span className={css.tag}> · bạn</span>}</span>
          <span className={css.detail}>
            {c.dan} dân · {c.quan} quan{s.debt[seatNo] ? ` · nợ ${s.debt[seatNo]}` : ''}
          </span>
        </div>
        {active && secs !== null && <span className={`${css.timer} ${secs <= 5 ? css.low : ''}`}>⏱ {secs}s</span>}
        <span className={css.score} aria-label={`${c.dan + c.quan * s.quanValue} điểm`}>{c.dan + c.quan * s.quanValue}</span>
      </div>
    );
  };

  let status: React.ReactNode;
  if (s.finished) {
    const w = s.finished.winnerIds[0] ?? null;
    const why = REASON[s.finished.reason] ?? s.finished.reason;
    status = s.finished.status === 'DRAW' ? <b>Hòa — {why}</b> : <><b>{w === myUserId ? 'Bạn' : name(w)}</b> thắng — {why}</>;
  } else if (frame) {
    status = <>Đang rải sỏi… {frame.hand > 0 && <>còn <b>{frame.hand}</b> trên tay</>}</>;
  } else if (myTurn) {
    status = <b>Lượt của bạn — {sel === null ? 'chọn một ô ở hàng dưới' : 'chọn hướng rải'}</b>;
  } else {
    status = <>Đang chờ <b>{name(s.turn)}</b>…</>;
  }
  const rai = s.lastMove?.steps.find((x) => x.t === 'rai');

  return (
    <div className={css.wrap}>
      {seat(1 - mySeat, css.topSeat)}
      <div className={css.board} role="group" aria-label="Bàn ô ăn quan">
        {quan(leftQ, 'l')}
        <div className={css.rows}>
          <div className={css.row}>{top.map(square)}</div>
          <div className={css.row}>{bottom.map(square)}</div>
        </div>
        {quan(rightQ, 'r')}
      </div>
      {seat(mySeat, css.bottomSeat)}
      <div role="status" aria-live="polite" className={css.status}>{status}</div>
      {rai && rai.t === 'rai' && !frame && (
        <p className={css.note}>{name(s.players[rai.seat]!)} hết dân, rải 5 sỏi{rai.borrowed ? ` (vay ${rai.borrowed})` : ''}.</p>
      )}
      {myTurn && (
        <div className={css.dirs}>
          <button type="button" className={css.dir} disabled={sel === null || !!frame} onClick={() => sel !== null && sendAction({ type: 'sow', pit: sel, dir: 'left' })}>
            ← Sang trái
          </button>
          <button type="button" className={css.dir} disabled={sel === null || !!frame} onClick={() => sel !== null && sendAction({ type: 'sow', pit: sel, dir: 'right' })}>
            Sang phải →
          </button>
        </div>
      )}
      {spectator && <p className={css.note}>Bạn đang xem ván đấu.</p>}
    </div>
  );
}
