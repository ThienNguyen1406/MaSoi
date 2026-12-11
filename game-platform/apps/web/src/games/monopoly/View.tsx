'use client';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  DECKS, groupTiles, hasMonopoly, JAIL_FINE, netWorth, rentFor, TILES, unmortgageCost,
  type MonopolyAction, type MonopolyPublic, type Tile,
} from '@gp/shared/games/monopoly/index';
import { Modal } from '@/components/Modal';
import type { GameViewProps } from '../types';
import { Dice3D } from './Dice3D';
import { tokenSpot, walkPath } from './geometry';
import { GROUPS, ICONS, PLACES, SEAT_COLORS, TOKENS } from './theme';
import css from './monopoly.module.css';

/** Tokens wait this long after a roll so the dice land first (dice.ts rolls for 1000ms). */
const DICE_MS = 1100;
const HOP_MS = 150;
const CORNER_TEXT: Partial<Record<Tile['type'], string>> = { start: 'Nhận 200đ', jail: 'Thăm tù', 'free-parking': 'Nghỉ chân' };
const CONFETTI = ['#ffc93c', '#ff3d7f', '#2fe0b0', '#7b61ff', '#35b8e8', '#fff'];

/** 0 is bottom-right, running clockwise round an 11×11 grid. */
function place(i: number): { row: number; col: number; side: string } {
  if (i % 10 === 0) return { row: i <= 10 ? 11 : 1, col: i === 0 || i === 30 ? 11 : 1, side: css.corner! };
  if (i < 10) return { row: 11, col: 11 - i, side: css.bottom! };
  if (i < 20) return { row: 21 - i, col: 1, side: css.left! };
  if (i < 30) return { row: 1, col: i - 19, side: css.top! };
  return { row: i - 29, col: 11, side: css.right! };
}

/** Tokens hop square by square once the dice have landed; reduced motion goes straight there. */
function useWalk(seats: MonopolyPublic['seats'], rollId: number): number[] {
  const targets = seats.map((p) => p.tile);
  const [shown, setShown] = useState(targets);
  const roll = useRef(rollId);
  const key = targets.join();
  useEffect(() => {
    const rolled = roll.current !== rollId;
    roll.current = rollId;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(targets);
      return;
    }
    let timer: ReturnType<typeof setInterval> | undefined;
    const step = () => setShown((cur) => {
      const next = targets.map((to, i) => walkPath(cur[i] ?? to, to, seats[i]!.inJail)[0] ?? to);
      if (next.join() === cur.join()) clearInterval(timer);
      return next.join() === cur.join() ? cur : next;
    });
    const wait = setTimeout(() => { step(); timer = setInterval(step, HOP_MS); }, rolled ? DICE_MS : 0);
    return () => { clearTimeout(wait); clearInterval(timer); };
  }, [key, rollId]); // eslint-disable-line react-hooks/exhaustive-deps
  return shown.length === targets.length ? shown : targets;
}

/** What a screen reader or tooltip says about a square. */
function tileLabel(s: MonopolyPublic, i: number, name: (i: number) => string): string {
  const sp = TILES[i]!;
  const owner = s.owned[i];
  const n = s.buildings[i] ?? 0;
  const here = s.seats.flatMap((p, k) => (p.tile === i && !p.bankrupt ? [name(k)] : []));
  return [
    sp.name, sp.price ? `giá ${sp.price}đ` : '', sp.tax ? `thuế ${sp.tax}đ` : '', owner !== undefined ? `chủ: ${name(owner)}` : '',
    n === 5 ? 'khách sạn' : n ? `${n} nhà` : '', s.mortgaged[i] ? 'đang thế chấp' : '',
    here.length ? `đang đứng: ${here.join(', ')}` : '',
  ].filter(Boolean).join(', ');
}

type Open = { tile: number } | 'assets' | 'trade' | null;
type BoardMode = '2d' | '3d';
const VIEW_KEY = 'gp:monopoly:view:v1';

export default function View({ room, myUserId, spectator, publicState: s, sendAction }: GameViewProps<MonopolyPublic>) {
  const [open, setOpen] = useState<Open>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const [mode, setMode] = useState<BoardMode>('2d');
  const shown = useWalk(s?.seats ?? [], s?.rollId ?? 0);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(VIEW_KEY);
      if (saved === '2d' || saved === '3d') setMode(saved);
    } catch { /* */ }
  }, []);

  const switchMode = (next: BoardMode) => {
    setMode(next);
    try { localStorage.setItem(VIEW_KEY, next); } catch { /* */ }
  };

  if (!s?.seats) return <p>Đang tải bàn chơi…</p>;

  const send = (a: MonopolyAction) => sendAction(a);
  const me = spectator ? -1 : s.seats.findIndex((p) => p.id === myUserId);
  const mine = me >= 0 && !s.seats[me]!.bankrupt && !s.winner ? s.seats[me]! : null;
  const name = (i: number) => (i === me ? 'Bạn' : room.players.find((p) => p.userId === s.seats[i]?.id)?.displayName ?? `Người chơi ${i + 1}`);
  const text = (t: string) => t.replace(/\{(\d)\}/g, (_, i) => name(Number(i)));
  const myTiles = Object.keys(s.owned).map(Number).filter((t) => s.owned[t] === me).sort((a, b) => a - b);
  const myTurn = !!mine && s.current === me;
  const tile = s.seats[s.current]!.tile;
  const card = s.card ? DECKS[s.card.deck][s.card.index]! : null;
  const walking = shown.some((t, i) => t !== s.seats[i]!.tile);
  const winner = s.winner ? s.seats.findIndex((p) => p.id === s.winner) : -1;

  const btn = (label: ReactNode, onClick: () => void, primary = false, disabled = false) => (
    <button type="button" className={`btn ${primary ? 'btn-primary' : ''}`} onClick={onClick} disabled={disabled}>{label}</button>
  );
  const surrender = () => {
    if (window.confirm('Tuyên bố phá sản và rời cuộc chơi? Không thể hoàn tác.')) send({ type: 'bankrupt' });
  };

  /* ---------------- what is the game waiting for ---------------- */
  let status: ReactNode;
  let actions: ReactNode = null;
  let banner: string;
  let canRoll = false;
  if (s.winner) {
    status = <b>{name(winner)} thắng! 🏆</b>;
    banner = `${name(winner)} thắng!`;
  } else if (s.auction) {
    const a = s.auction;
    const turn = !!mine && a.bidder === me;
    banner = 'Đấu giá!';
    status = (
      <>
        Đấu giá <b>{TILES[a.tile]!.name}</b> (giá gốc {TILES[a.tile]!.price}đ):{' '}
        {a.highestBidder === null ? 'chưa ai trả' : <><b>{a.highest}đ</b> của {name(a.highestBidder)}</>}
        {' · '}{turn ? <b>đến lượt bạn trả giá</b> : <>chờ {name(a.bidder)}</>}
      </>
    );
    if (turn) {
      actions = (
        <>
          {[1, 10, 50].map((step) => (
            <button key={step} type="button" className="btn btn-primary" disabled={a.highest + step > mine.cash} onClick={() => send({ type: 'bid', amount: a.highest + step })}>
              {a.highest + step}đ
            </button>
          ))}
          {btn('Bỏ', () => send({ type: 'pass' }))}
        </>
      );
    }
  } else if (s.phase === 'debt') {
    const d = s.debt!;
    banner = `${name(s.current)} đang nợ`;
    status = <>{name(s.current)} nợ <b>{d.amount}đ</b> {d.creditor === null ? 'ngân hàng' : <>cho {name(d.creditor)}</>}{myTurn && ' — bán nhà hoặc thế chấp để trả'}</>;
    if (myTurn) {
      actions = (
        <>
          {btn(`Trả ${d.amount}đ`, () => send({ type: 'pay_debt' }), true, mine.cash < d.amount)}
          {btn('🏠 Xoay tiền', () => setOpen('assets'))}
          {btn('Phá sản', surrender)}
        </>
      );
    }
  } else {
    banner = myTurn ? 'Lượt của bạn' : `Lượt của ${name(s.current)}`;
    if (s.phase === 'buy') {
      const t = TILES[tile]!;
      status = <>{name(s.current)} đến <b>{t.name}</b> · giá {t.price}đ</>;
      if (myTurn) {
        actions = (
          <>
            {btn(`Mua ${t.price}đ`, () => send({ type: 'buy' }), true, mine.cash < t.price!)}
            {btn('Không mua → đấu giá', () => send({ type: 'decline' }))}
            {btn('Xem thẻ đất', () => setOpen({ tile }))}
          </>
        );
      }
    } else if (card) {
      status = <>{name(s.current)} rút thẻ <b>{card.title}</b>: {card.body}</>;
      if (myTurn) actions = btn('Thực hiện', () => send({ type: 'card_ok' }), true);
    } else if (myTurn) {
      status = mine.inJail
        ? <b>Bạn đang ở tù (đã thử {mine.jailTurns}/3) — đổ ra đôi để ra</b>
        : <b>Lượt của bạn — đổ xúc xắc{s.doubles > 0 && ' (được đổ tiếp vì ra đôi)'}</b>;
      canRoll = true;
      actions = mine.inJail && (
        <>
          {mine.inJail && btn(`Nộp ${JAIL_FINE}đ`, () => send({ type: 'jail_pay' }), false, mine.cash < JAIL_FINE)}
          {mine.inJail && mine.jailCards > 0 && btn('Dùng thẻ ra tù', () => send({ type: 'jail_card' }))}
        </>
      );
    } else status = <>Đang chờ <b>{name(s.current)}</b>…</>;
  }

  const t = s.trade;
  const tradeLine = (cash: number, tiles: number[], cards: number) =>
    [cash ? `${cash}đ` : '', ...tiles.map((x) => TILES[x]!.name), cards ? `${cards} thẻ ra tù` : ''].filter(Boolean).join(', ') || 'không gì';

  // Tokens sharing a square spread out in seat order.
  const alive = s.seats.flatMap((p, k) => (p.bankrupt ? [] : [k]));
  const spot = (k: number) => {
    const mates = alive.filter((j) => shown[j] === shown[k]);
    return tokenSpot(shown[k]!, mates.indexOf(k), mates.length);
  };

  const inspectIdx = hovered ?? tile;
  const inspectTile = TILES[inspectIdx]!;
  const inspectOwner = s.owned[inspectIdx];
  const inspectBuildings = s.buildings[inspectIdx] ?? 0;
  const [, inspectIcon] = PLACES[inspectTile.name] ?? [inspectTile.name, ICONS[inspectTile.type]];

  return (
    <div className={css.wrap}>
      <div className={css.topBar}>
        <ul className={css.seats} aria-label="Người chơi">
          {s.seats.map((p, i) => (
            <li key={p.id} className={`${css.seat} ${!s.winner && s.current === i ? css.turn : ''} ${p.bankrupt ? css.gone : ''}`} aria-current={!s.winner && s.current === i ? 'true' : undefined}>
              <i className={css.avatar} style={{ background: SEAT_COLORS[i] }} aria-hidden>{TOKENS[i]}</i>
              <span className={css.who}>
                <b>{name(i)}</b>
                <small>{p.bankrupt ? 'Phá sản' : <>{p.cash}đ{p.inJail && ' · 🔒'}{p.jailCards > 0 && ` · 🎫${p.jailCards}`}</>}</small>
              </span>
              {!p.bankrupt && <span className={css.srOnly}>tổng tài sản {netWorth(s, i)}đ{p.inJail && ', đang ở tù'}</span>}
            </li>
          ))}
        </ul>

        <div className={css.viewToggle} role="group" aria-label="Chế độ xem bàn cờ">
          <button type="button" className={`${css.viewBtn} ${mode === '2d' ? css.viewBtnActive : ''}`} onClick={() => switchMode('2d')}>
            📐 2D dễ đọc
          </button>
          <button type="button" className={`${css.viewBtn} ${mode === '3d' ? css.viewBtnActive : ''}`} onClick={() => switchMode('3d')}>
            🧊 3D
          </button>
        </div>
      </div>

      <div className={css.layout}>
        <div className={`${css.boardBox} ${mode === '3d' ? css.iso : ''}`}>
          <div className={css.board} role="group" aria-label="Bàn cờ tỷ phú">
            {TILES.map((sp, i) => {
              const { row, col, side } = place(i);
              const owner = s.owned[i];
              const n = s.buildings[i] ?? 0;
              const label = tileLabel(s, i, name);
              const [short, icon] = PLACES[sp.name] ?? [sp.name, ICONS[sp.type]];
              const strip = owner !== undefined ? TOKENS[owner] : sp.price ? sp.price : sp.tax ? `-${sp.tax}` : null;
              return (
                <button
                  key={i}
                  type="button"
                  className={`${css.cell} ${side} ${owner !== undefined ? css.owned : ''} ${!s.winner && !walking && i === tile ? css.active : ''} ${s.mortgaged[i] ? css.mortgaged : ''}`}
                  style={{
                    gridRow: row, gridColumn: col,
                    '--g': sp.group ? GROUPS[sp.group][0] : '#a99bf0',
                    '--o': owner !== undefined ? SEAT_COLORS[owner] : 'transparent',
                  } as CSSProperties}
                  aria-label={label}
                  title={label}
                  onMouseEnter={() => setHovered(i)}
                  onMouseLeave={() => setHovered((cur) => (cur === i ? null : cur))}
                  onClick={() => setOpen({ tile: i })}
                >
                  {sp.group && (
                    <span className={css.strip} aria-hidden>
                      {n === 5 ? <i className={css.hotel} /> : Array.from({ length: n }, (_, k) => <i key={k} className={css.house} />)}
                    </span>
                  )}
                  <span className={css.head} aria-hidden>
                    <span className={css.icon}>{icon}</span>
                    {strip !== null && <span className={css.price}>{strip}{s.mortgaged[i] ? '🔒' : ''}</span>}
                  </span>
                  <span className={css.name} aria-hidden>{short}</span>
                  {CORNER_TEXT[sp.type] && <small className={css.sub} aria-hidden>{CORNER_TEXT[sp.type]}</small>}
                </button>
              );
            })}

            <div className={css.centre} aria-hidden>
              <span className={`${css.deck} ${css.chance}`}><b>❓</b>Cơ hội</span>
              <span className={`${css.deck} ${css.community}`}><b>🎁</b>Cộng đồng</span>
            </div>

            <div className={css.tokens} aria-hidden>
              {alive.map((k) => {
                const [x, y] = spot(k);
                const crowd = alive.filter((j) => shown[j] === shown[k]).length > 1;
                return (
                  <i key={k} className={`${css.token} ${crowd ? css.crowd : ''} ${!s.winner && k === s.current ? css.me : ''}`} style={{ left: `${x * 100}%`, top: `${y * 100}%`, background: SEAT_COLORS[k] }}>
                    <span key={shown[k]} className={css.hop}>{TOKENS[k]}</span>
                  </i>
                );
              })}
            </div>
          </div>

          {/* Upright over the tilted board, so the dice and text stay readable. */}
          <div className={css.hud}>
              <span className={css.round}>Vòng {s.round}/{s.roundLimit}</span>
              <Dice3D dice={s.dice} rollId={s.rollId} />
              {canRoll && !walking
                ? <button type="button" className={css.rollBtn} onClick={() => send({ type: 'roll' })}>🎲 Đổ xúc xắc</button>
                : <p className={`${css.banner} ${s.winner ? css.win : ''}`}>{banner}</p>}
              {s.winner && (
                <span className={css.confetti} aria-hidden>
                  {Array.from({ length: 18 }, (_, k) => (
                    <i key={k} style={{ left: `${(k * 37) % 100}%`, background: CONFETTI[k % CONFETTI.length], animationDelay: `${(k % 6) * 0.35}s` }} />
                  ))}
                </span>
              )}
              {card && s.card && !walking && (
                <div key={`${s.card.deck}${s.card.index}`} className={`${css.cardShow} ${s.card.deck === 'chance' ? css.chance : css.community}`} aria-hidden>
                  <small>{s.card.deck === 'chance' ? '❓ Cơ hội' : '🎁 Quỹ cộng đồng'}</small>
                  <b>{card.title}</b>
                  <span>{card.body}</span>
                </div>
              )}
          </div>
        </div>

        <div className={css.side}>
          <div className={css.panel}>
            <p className={css.status} role="status">{status}</p>
            <div
              className={css.inspector}
              style={{ '--g': inspectTile.group ? GROUPS[inspectTile.group][0] : '#52796f' } as CSSProperties}
            >
              <div className={css.inspectorHead}>
                <span className={css.inspectorTitle}>
                  <span aria-hidden>{inspectIcon}</span>
                  <span>{inspectTile.name}</span>
                </span>
                <button type="button" className={css.inspectorBtn} onClick={() => setOpen({ tile: inspectIdx })}>
                  Chi tiết
                </button>
              </div>
              <p className={css.inspectorMeta}>
                {inspectTile.price
                  ? `Giá ${inspectTile.price}đ · ${
                      inspectOwner === undefined
                        ? 'Chưa có chủ'
                        : `Chủ: ${name(inspectOwner)}${
                            s.mortgaged[inspectIdx]
                              ? ' (thế chấp)'
                              : inspectTile.type !== 'utility'
                                ? ` · Thuê ${rentFor(s, inspectIdx, 0)}đ`
                                : ''
                          }${inspectBuildings === 5 ? ' · 🏨 Khách sạn' : inspectBuildings ? ` · 🏠 ${inspectBuildings} nhà` : ''}`
                    }`
                  : inspectTile.tax
                    ? `Thuế phải nộp: ${inspectTile.tax}đ`
                    : CORNER_TEXT[inspectTile.type] ?? 'Ô sự kiện đặc biệt'}
              </p>
            </div>
            <ul className={css.feed} aria-live="polite">
              {s.log.slice(-2).map((l) => <li key={l.id}>{text(l.text)}</li>)}
            </ul>
            {actions && <div className={css.actions}>{actions}</div>}
            {t && !s.winner && (
              <div className={css.trade}>
                <p>
                  <b>{name(t.from)}</b> đề nghị với <b>{name(t.to)}</b>: đưa {tradeLine(t.giveCash, t.giveTiles, t.giveCards)} — lấy {tradeLine(t.getCash, t.getTiles, t.getCards)}
                </p>
                <div className={css.actions}>
                  {mine && t.to === me && <>{btn('Đồng ý', () => send({ type: 'trade_accept' }), true)}{btn('Từ chối', () => send({ type: 'trade_decline' }))}</>}
                  {mine && t.from === me && btn('Hủy đề nghị', () => send({ type: 'trade_cancel' }))}
                </div>
              </div>
            )}
            {mine && (
              <div className={css.actions}>
                {btn(`🏠 Tài sản (${myTiles.length})`, () => setOpen('assets'))}
                {btn('🤝 Giao dịch', () => setOpen('trade'), false, s.phase !== 'idle' || !!t)}
                {s.phase !== 'debt' && btn('🏳️ Bỏ cuộc', surrender)}
              </div>
            )}
          </div>

          <details className={css.history}>
            <summary>Nhật ký ván</summary>
            <ol>{[...s.log].reverse().map((l) => <li key={l.id}>{text(l.text)}</li>)}</ol>
          </details>
        </div>
      </div>

      {open !== null && typeof open === 'object' && (
        <Modal title={TILES[open.tile]!.name} onClose={() => setOpen(null)}>
          <TileInfo s={s} i={open.tile} name={name} />
          {mine && s.owned[open.tile] === me && <Manage s={s} i={open.tile} me={me} send={send} />}
        </Modal>
      )}
      {open === 'assets' && mine && (
        <Modal title={`Tài sản · ${mine.cash}đ`} onClose={() => setOpen(null)}>
          {myTiles.length === 0 && <p>Bạn chưa có đất nào.</p>}
          <div className={css.list}>
            {myTiles.map((i) => (
              <button key={i} type="button" className={css.row} onClick={() => setOpen({ tile: i })} style={{ '--g': TILES[i]!.group ? GROUPS[TILES[i]!.group!][0] : '#6152e6' } as CSSProperties}>
                <span>{TILES[i]!.name}</span>
                <small>{s.mortgaged[i] ? 'thế chấp' : s.buildings[i] === 5 ? 'khách sạn' : s.buildings[i] ? `${s.buildings[i]} nhà` : TILES[i]!.group ? GROUPS[TILES[i]!.group!][1] : ''} ›</small>
              </button>
            ))}
          </div>
        </Modal>
      )}
      {open === 'trade' && mine && (
        <TradeForm s={s} me={me} name={name} onClose={() => setOpen(null)} send={(a) => { send(a); setOpen(null); }} />
      )}
    </div>
  );
}

function TileInfo({ s, i, name }: { s: MonopolyPublic; i: number; name: (i: number) => string }) {
  const t = TILES[i]!;
  if (!t.price) {
    const about: Partial<Record<Tile['type'], string>> = {
      start: 'Đi qua nhận 200đ.', jail: 'Thăm tù thì không sao. Ở tù: nộp 50đ, dùng thẻ hoặc đổ ra đôi.', 'free-parking': 'Nghỉ chân, không mất gì.',
      'go-to-jail': 'Dừng ở đây là vào tù ngay.', chance: 'Rút một thẻ Cơ hội.', community: 'Rút một thẻ Quỹ cộng đồng.', tax: `Nộp ${t.tax}đ.`,
    };
    return <p>{about[t.type]}</p>;
  }
  const owner = s.owned[i];
  const rows: [string, string][] =
    t.type === 'property' ? ['Đất trống', '1 nhà', '2 nhà', '3 nhà', '4 nhà', 'Khách sạn'].map((l, k) => [l, `${t.rent![k]}đ`])
    : t.type === 'railroad' ? t.rent!.map((v, k) => [`Có ${k + 1} ga`, `${v}đ`])
    : [['Có 1 nhà máy', `xúc xắc × ${t.rent![0]}`], ['Có cả 2', `xúc xắc × ${t.rent![1]}`]];
  return (
    <>
      {t.group && <p className={css.band} style={{ '--g': GROUPS[t.group][0] } as CSSProperties}>Nhóm {GROUPS[t.group][1]} ({groupTiles(t.group).length} ô)</p>}
      <p>Giá {t.price}đ · Chủ: <b>{owner === undefined ? 'chưa có' : name(owner)}</b>
        {owner !== undefined && (s.mortgaged[i] ? ' · đang thế chấp' : t.type !== 'utility' ? ` · thuê hiện tại ${rentFor(s, i, 0)}đ` : '')}</p>
      <table className={css.rent}>
        <tbody>{rows.map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}</tbody>
      </table>
      <p><small>{t.group && `Đủ nhóm màu: thuê đất trống gấp đôi. Mỗi nhà ${t.houseCost}đ. `}Thế chấp được {t.mortgage}đ, chuộc {unmortgageCost(i)}đ.</small></p>
    </>
  );
}

function Manage({ s, i, me, send }: { s: MonopolyPublic; i: number; me: number; send: (a: MonopolyAction) => void }) {
  const t = TILES[i]!;
  const n = s.buildings[i] ?? 0;
  const cash = s.seats[me]!.cash;
  const canBuild = s.phase === 'idle' && hasMonopoly(s, me, i) && !s.mortgaged[i] && n < 5 && cash >= (t.houseCost ?? 0)
    && groupTiles(t.group!).every((x) => (s.buildings[x] ?? 0) >= n);
  const canSell = n > 0 && groupTiles(t.group!).every((x) => (s.buildings[x] ?? 0) <= n);
  return (
    <div className={css.actions}>
      {t.group && <button type="button" className="btn btn-primary" disabled={!canBuild} onClick={() => send({ type: 'build', tile: i })}>Xây {n === 4 ? 'khách sạn' : 'nhà'} ({t.houseCost}đ)</button>}
      {n > 0 && <button type="button" className="btn" disabled={!canSell} onClick={() => send({ type: 'sell', tile: i })}>Bán nhà (+{Math.floor(t.houseCost! / 2)}đ)</button>}
      {s.mortgaged[i]
        ? <button type="button" className="btn" disabled={cash < unmortgageCost(i)} onClick={() => send({ type: 'unmortgage', tile: i })}>Chuộc ({unmortgageCost(i)}đ)</button>
        : <button type="button" className="btn" disabled={n > 0} onClick={() => send({ type: 'mortgage', tile: i })}>Thế chấp (+{t.mortgage}đ)</button>}
    </div>
  );
}

function TradeForm({ s, me, name, send, onClose }: {
  s: MonopolyPublic; me: number; name: (i: number) => string; send: (a: MonopolyAction) => void; onClose: () => void;
}) {
  const others = s.seats.flatMap((p, i) => (i !== me && !p.bankrupt ? [i] : []));
  const [to, setTo] = useState(others[0] ?? 0);
  const [cash, setCash] = useState(['', '']);
  const [cards, setCards] = useState([0, 0]);
  const [tiles, setTiles] = useState<number[]>([]);
  const owned = (who: number) => Object.keys(s.owned).map(Number).filter((t) => s.owned[t] === who && !s.buildings[t]);
  const amount = (k: number) => Math.max(0, Math.floor(Number(cash[k]) || 0));
  const give = tiles.filter((t) => s.owned[t] === me);
  const get = tiles.filter((t) => s.owned[t] === to);

  const column = (k: number, who: number, title: string) => (
    <fieldset className={css.column}>
      <legend>{title}</legend>
      <label>Tiền (có {s.seats[who]!.cash}đ)
        <input type="number" inputMode="numeric" min={0} max={s.seats[who]!.cash} value={cash[k]} onChange={(e) => setCash(cash.map((v, j) => (j === k ? e.target.value : v)))} />
      </label>
      {s.seats[who]!.jailCards > 0 && (
        <label className={css.check}>
          <input type="checkbox" checked={cards[k]! > 0} onChange={(e) => setCards(cards.map((v, j) => (j === k ? Number(e.target.checked) : v)))} />
          1 thẻ ra tù
        </label>
      )}
      {owned(who).map((t) => (
        <label key={t} className={css.check}>
          <input type="checkbox" checked={tiles.includes(t)} onChange={() => setTiles(tiles.includes(t) ? tiles.filter((x) => x !== t) : [...tiles, t])} />
          {TILES[t]!.name}{s.mortgaged[t] ? ' 🔒' : ''}
        </label>
      ))}
    </fieldset>
  );

  return (
    <Modal title="Giao dịch" onClose={onClose}>
      <label>Với
        <select value={to} onChange={(e) => { setTo(Number(e.target.value)); setTiles(give); setCards([cards[0]!, 0]); }}>
          {others.map((i) => <option key={i} value={i}>{name(i)}</option>)}
        </select>
      </label>
      <div className={css.columns}>
        {column(0, me, 'Bạn đưa')}
        {column(1, to, 'Bạn nhận')}
      </div>
      <p><small>Ô đang có nhà không giao dịch được.</small></p>
      <button
        type="button"
        className="btn btn-primary"
        disabled={amount(0) > s.seats[me]!.cash || amount(1) > s.seats[to]!.cash || !(amount(0) || amount(1) || give.length || get.length || cards[0] || cards[1])}
        onClick={() => send({ type: 'trade_offer', to, giveCash: amount(0), getCash: amount(1), giveTiles: give, getTiles: get, giveCards: cards[0]!, getCards: cards[1]! })}
      >
        Gửi đề nghị (30 giây)
      </button>
    </Modal>
  );
}
