'use client';
import { useEffect, useMemo, useState } from 'react';
import { legalMoves, type ChessMove, type ChessPublicState } from '@gp/shared/games/chess/index';
import type { GameViewProps } from '../types';
import css from './chess.module.css';

// Filled glyphs for both sides (colour comes from CSS); U+FE0E keeps ♟ from rendering as an emoji.
const GLYPH: Record<string, string> = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
const glyph = (p: string) => `${GLYPH[p.toLowerCase()]}︎`;
const NAME: Record<string, string> = { k: 'vua', q: 'hậu', r: 'xe', b: 'tượng', n: 'mã', p: 'tốt' };
const VALUE: Record<string, number> = { q: 9, r: 5, b: 3, n: 3, p: 1 };
const START: Record<string, number> = { q: 1, r: 2, b: 2, n: 2, p: 8 };
const FILES = 'abcdefgh';
const REASON: Record<string, string> = {
  checkmate: 'chiếu hết', stalemate: 'hết nước đi (pat)', insufficient_material: 'không đủ quân chiếu hết',
  threefold_repetition: 'lặp lại thế cờ 3 lần', fifty_move_rule: 'luật 50 nước', resign: 'đầu hàng',
  timeout: 'hết giờ', agreed_draw: 'hai bên đồng ý hòa', forfeit: 'rời ván',
};

/** FEN piece placement -> map square -> piece letter. */
function parseBoard(fen: string): Record<string, string> {
  const out: Record<string, string> = {};
  fen.split(' ')[0]!.split('/').forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += Number(ch);
      else out[`${FILES[f++]}${8 - r}`] = ch;
    }
  });
  return out;
}

const fmt = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export default function View({ room, myUserId, spectator, publicState, clockOffset, sendAction }: GameViewProps<ChessPublicState>) {
  const ps = publicState;
  const [selected, setSelected] = useState<string | null>(null);
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null);
  const [now, setNow] = useState(() => Date.now() + clockOffset);

  useEffect(() => {
    if (!ps?.clocks.running || ps.result) return;
    const t = setInterval(() => setNow(Date.now() + clockOffset), 250);
    return () => clearInterval(t);
  }, [ps?.clocks.running, ps?.result, clockOffset]);

  useEffect(() => { setSelected(null); setPromo(null); }, [ps?.fen]);

  const board = useMemo(() => (ps ? parseBoard(ps.fen) : {}), [ps?.fen]);
  const moves = useMemo<ChessMove[]>(() => (ps && !ps.result ? legalMoves(ps.fen) : []), [ps?.fen, ps?.result]);

  if (!ps) return <p>Đang tải bàn cờ…</p>;

  const name = (id: string) => room.players.find((p) => p.userId === id)?.displayName ?? 'Người chơi';
  const myColor = spectator ? null : myUserId === ps.players.black ? 'b' : myUserId === ps.players.white ? 'w' : null;
  const flipped = myColor === 'b';
  const myTurn = myColor !== null && ps.turn === myColor && !ps.result;
  const targets = selected ? moves.filter((m) => m.from === selected) : [];
  const kingInCheck = ps.check ? Object.keys(board).find((sq) => board[sq] === (ps.turn === 'w' ? 'K' : 'k')) : undefined;
  const colorOf = (p: string) => (p === p.toUpperCase() ? 'w' : 'b');

  const running = (side: 'white' | 'black') => ps.clocks.running && !ps.result && (side === 'white') === (ps.turn === 'w');
  const remaining = (side: 'white' | 'black') =>
    running(side) ? ps.clocks[side] - (now - ps.clocks.turnStartedAt) : ps.clocks[side];

  // Material on board per colour; captured = start minus present (clamped, promotions make it fuzzy).
  const count = { w: {} as Record<string, number>, b: {} as Record<string, number> };
  let material = 0; // white minus black
  for (const p of Object.values(board)) {
    const t = p.toLowerCase(), c = colorOf(p);
    count[c][t] = (count[c][t] ?? 0) + 1;
    material += (VALUE[t] ?? 0) * (c === 'w' ? 1 : -1);
  }
  const takenFrom = (c: 'w' | 'b') =>
    (['q', 'r', 'b', 'n', 'p'] as const).flatMap((t) => Array<string>(Math.max(0, START[t]! - (count[c][t] ?? 0))).fill(c === 'w' ? t.toUpperCase() : t));

  const click = (sq: string) => {
    if (!myTurn) return;
    const opts = targets.filter((m) => m.to === sq);
    if (opts.length) {
      if (opts.some((m) => m.promotion)) setPromo({ from: selected!, to: sq });
      else sendAction({ type: 'move', from: selected, to: sq });
      setSelected(null);
      return;
    }
    const piece = board[sq];
    const mine = piece && colorOf(piece) === myColor;
    setSelected(mine && sq !== selected ? sq : null);
  };

  const ranks = flipped ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
  const files = flipped ? [...FILES].reverse() : [...FILES];
  const pos = (sq: string) => [files.indexOf(sq[0]!), ranks.indexOf(Number(sq[1]))] as const;
  const top = flipped ? 'white' : 'black';
  const bottom = flipped ? 'black' : 'white';

  const seat = (side: 'white' | 'black', posClass?: string) => {
    const c = side === 'white' ? 'w' : 'b';
    const active = !ps.result && ps.turn === c;
    const ms = remaining(side);
    const lead = c === 'w' ? material : -material;
    const taken = takenFrom(c === 'w' ? 'b' : 'w');
    const id = ps.players[side];
    return (
      <div className={`${css.seat} ${posClass ?? ''} ${active ? css.turn : ''}`}>
        <span className={`${css.badge} ${c === 'w' ? css.whitePiece : css.blackPiece}`} aria-hidden>{glyph('k')}</span>
        <div className={css.who}>
          <span className={css.name}>
            {name(id)}
            <span className={css.tag}>{c === 'w' ? 'trắng' : 'đen'}{id === myUserId ? ' · bạn' : ''}</span>
          </span>
          <span className={css.tray} aria-label={taken.length ? `Đã ăn ${taken.length} quân` : 'Chưa ăn quân nào'}>
            {taken.map((p, i) => (
              <span key={i} className={`${css.mini} ${colorOf(p) === 'w' ? css.whitePiece : css.blackPiece}`}>{glyph(p)}</span>
            ))}
            {lead > 0 && <span className={css.lead}>+{lead}</span>}
          </span>
        </div>
        <span
          className={`${css.clock} ${running(side) ? css.running : ''} ${running(side) && ms < 20_000 ? css.low : ''}`}
          role="timer"
          aria-label={`Đồng hồ ${name(id)}: ${fmt(ms)}`}
        >
          {fmt(ms)}
        </span>
      </div>
    );
  };

  const result = ps.result;
  let status: React.ReactNode;
  if (result) {
    const why = REASON[result.reason] ?? result.reason;
    const w = result.winnerIds[0];
    status = <b>{result.status === 'DRAW' ? `Hòa — ${why}` : `${w === myUserId ? 'Bạn' : name(w!)} thắng — ${why}`}</b>;
  } else if (myTurn) {
    status = <b>{ps.check ? 'Bạn đang bị chiếu! ' : 'Lượt của bạn — '}{selected ? 'chọn ô để đi' : 'chọn một quân'}</b>;
  } else {
    status = <>{ps.check && <b className={css.checkText}>Chiếu! </b>}Đang chờ <b>{name(ps.turnPlayerId)}</b>…</>;
  }
  const offerFromOpp = ps.drawOffer && ps.drawOffer !== myUserId && myColor;

  return (
    <div className={css.wrap}>
      <div className={css.main}>
        {seat(top, css.topSeat)}
        <div className={css.frame}>
          <div className={css.board} role="grid" aria-label="Bàn cờ vua">
            {ranks.map((r) =>
              files.map((f) => {
                const sq = `${f}${r}`;
                const piece = board[sq];
                const dark = (FILES.indexOf(f) + r) % 2 === 0;
                const target = targets.find((m) => m.to === sq);
                const moved = ps.lastMove?.to === sq;
                const [tx, ty] = pos(sq);
                const [fx, fy] = ps.lastMove ? pos(ps.lastMove.from) : [tx, ty];
                const cls = [
                  css.sq, dark ? css.dark : css.light,
                  ps.lastMove && (ps.lastMove.from === sq || moved) ? css.last : '',
                  selected === sq ? css.selected : '',
                  kingInCheck === sq ? css.check : '',
                  myTurn && (target || (piece && colorOf(piece) === myColor)) ? css.can : '',
                ].join(' ');
                const label = `${sq}${piece ? `, ${NAME[piece.toLowerCase()]} ${colorOf(piece) === 'w' ? 'trắng' : 'đen'}` : ''}${target ? ', đi được' : ''}`;
                return (
                  <button key={sq} type="button" className={cls} onClick={() => click(sq)} aria-label={label} aria-pressed={selected === sq}>
                    {piece && (
                      <span
                        key={moved ? ps.history.length : 'p'}
                        className={`${css.piece} ${colorOf(piece) === 'w' ? css.whitePiece : css.blackPiece} ${moved ? css.moved : ''}`}
                        style={moved ? ({ '--dx': fx - tx, '--dy': fy - ty } as React.CSSProperties) : undefined}
                        aria-hidden
                      >
                        {glyph(piece)}
                      </span>
                    )}
                    {target && <span className={piece ? css.ring : css.dot} aria-hidden />}
                    {f === files[0] && <span className={css.rankLabel} aria-hidden>{r}</span>}
                    {r === ranks[7] && <span className={css.fileLabel} aria-hidden>{f}</span>}
                  </button>
                );
              }),
            )}
          </div>
          {promo && (
            <div className={css.promo} role="dialog" aria-label="Phong cấp">
              <span>Phong cấp thành</span>
              <div className={css.promoRow}>
                {(['q', 'r', 'b', 'n'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={css.promoBtn}
                    aria-label={NAME[p]}
                    onClick={() => { sendAction({ type: 'move', ...promo, promotion: p }); setPromo(null); }}
                  >
                    <span className={myColor === 'w' ? css.whitePiece : css.blackPiece} aria-hidden>{glyph(p)}</span>
                  </button>
                ))}
              </div>
              <button type="button" className={css.btn} onClick={() => setPromo(null)}>Hủy</button>
            </div>
          )}
        </div>
        {seat(bottom, css.bottomSeat)}
        <div role="status" aria-live="polite" className={css.status}>{status}</div>
      </div>

      {( (myColor && !result) || spectator || ps.history.length > 0 ) && (
        <aside className={css.side}>
          {myColor && !result && (
            <div className={css.actions}>
              {offerFromOpp ? (
                <>
                  <span>Đối thủ cầu hòa.</span>
                  <button type="button" className={css.btn} onClick={() => sendAction({ type: 'accept_draw' })}>Đồng ý</button>
                  <button type="button" className={css.btn} onClick={() => sendAction({ type: 'decline_draw' })}>Từ chối</button>
                </>
              ) : (
                <button type="button" className={css.btn} disabled={ps.drawOffer === myUserId} onClick={() => sendAction({ type: 'offer_draw' })}>
                  {ps.drawOffer === myUserId ? 'Đã cầu hòa…' : '½ Cầu hòa'}
                </button>
              )}
              <button type="button" className={`${css.btn} ${css.danger}`} onClick={() => { if (confirm('Đầu hàng ván này?')) sendAction({ type: 'resign' }); }}>
                Đầu hàng
              </button>
            </div>
          )}
          {spectator && <p className={css.note}>Bạn đang xem ván đấu.</p>}
          {ps.history.length > 0 && (
            <ol className={css.moves} aria-label="Các nước đã đi">
              {ps.history.reduce<string[][]>((acc, san, i) => (i % 2 ? acc[acc.length - 1]!.push(san) : acc.push([san]), acc), []).map((pair, i) => (
                <li key={i}><span>{pair[0]}</span><span>{pair[1] ?? ''}</span></li>
              ))}
            </ol>
          )}
        </aside>
      )}
    </div>
  );
}
