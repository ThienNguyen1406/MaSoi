import { describe, expect, it } from 'vitest';
import { seededRng } from '../../rng';
import { chess, legalMoves, type ChessState } from './index';

const W = 'alice';
const B = 'bob';
const ctx = (now = 1000) => ({ now, rng: seededRng(1) });

function start(settings: Record<string, unknown> = {}, now = 1000): ChessState {
  return chess.createInitialState({ playerIds: [W, B], settings: chess.parseSettings(settings) }, ctx(now));
}

/** Custom start position (for endgame tests). */
function fromFen(fen: string, settings: Record<string, unknown> = {}): ChessState {
  return { ...start(settings), startFen: fen, fen };
}

/** Validate + apply; throws with the code if rejected. */
function act(s: ChessState, who: string, action: unknown, now = 1000): ChessState {
  const v = chess.validateAction(s, who, action, ctx(now));
  if (!v.ok) throw new Error(v.code);
  return chess.applyAction(s, who, action, ctx(now));
}

function play(s: ChessState, moves: string[], now = 1000): ChessState {
  for (const m of moves) s = act(s, s.fen.split(' ')[1] === 'w' ? W : B, mv(m), now);
  return s;
}
const mv = (m: string) => ({ type: 'move', from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
const code = (s: ChessState, who: string, action: unknown) => {
  const v = chess.validateAction(s, who, action, ctx());
  return v.ok ? 'OK' : v.code;
};

describe('chess engine', () => {
  it('parses settings with defaults and bounds', () => {
    expect(chess.parseSettings({})).toEqual({ minutes: 10, increment: 0 });
    expect(chess.parseSettings({ minutes: 3, increment: 2 })).toEqual({ minutes: 3, increment: 2 });
    expect(() => chess.parseSettings({ minutes: 0 })).toThrow();
    expect(() => chess.parseSettings({ increment: 31 })).toThrow();
  });

  it('legal and illegal moves, out of turn, non-player, bad action', () => {
    const s = start();
    expect(code(s, W, mv('e2e4'))).toBe('OK');
    expect(code(s, W, mv('e2e5'))).toBe('ILLEGAL_MOVE');
    expect(code(s, B, mv('e7e5'))).toBe('NOT_YOUR_TURN');
    expect(code(s, 'carol', mv('e2e4'))).toBe('NOT_A_PLAYER');
    expect(code(s, W, { type: 'move', from: 'z9', to: 'e4' })).toBe('BAD_ACTION');
    expect(code(s, W, { type: 'fly' })).toBe('BAD_ACTION');
    const n = act(s, W, mv('e2e4'));
    expect(n.moves).toEqual(['e4']);
    const pub = chess.getPublicState(n);
    expect(pub.turn).toBe('b');
    expect(pub.turnPlayerId).toBe(B);
    expect(pub.lastMove).toEqual({ from: 'e2', to: 'e4' });
    expect(chess.getPrivateState(n, W)).toBeNull();
  });

  it('castling', () => {
    const s = play(start(), ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'e1g1']);
    expect(s.moves.at(-1)).toBe('O-O');
    expect(s.fen.startsWith('r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQ1RK1 b')).toBe(true);
  });

  it('en passant', () => {
    const s = play(start(), ['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6']);
    expect(s.moves.at(-1)).toBe('exd6');
    expect(s.fen.split(' ')[0]).toBe('rnbqkbnr/1pp1pppp/p2P4/8/8/8/PPPP1PPP/RNBQKBNR');
  });

  it('promotion needs a piece', () => {
    const s = fromFen('k7/4P3/8/8/8/8/8/K7 w - - 0 1');
    expect(code(s, W, mv('e7e8'))).toBe('ILLEGAL_MOVE');
    const q = act(s, W, mv('e7e8q'));
    expect(q.moves).toEqual(['e8=Q+']);
    expect(q.result).toBeNull();
    const n = act(s, W, mv('e7e8n')); // K+N vs K
    expect(n.moves).toEqual(['e8=N']);
    expect(n.result).toMatchObject({ status: 'DRAW', reason: 'insufficient_material' });
  });

  it("fool's mate", () => {
    const s = play(start(), ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
    expect(chess.checkOutcome(s)).toEqual({ status: 'WIN', winnerIds: [B], reason: 'checkmate' });
    expect(chess.getPublicState(s).check).toBe(true);
    expect(chess.nextDeadline!(s)).toBeNull();
    expect(code(s, W, mv('e2e4'))).toBe('GAME_OVER');
  });

  it('stalemate', () => {
    const s = act(fromFen('k7/8/1Q6/8/8/8/8/K7 w - - 0 1'), W, mv('b6c7'));
    expect(chess.checkOutcome(s)).toMatchObject({ status: 'DRAW', reason: 'stalemate' });
  });

  it('threefold repetition', () => {
    const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
    const s = play(start(), [...shuffle, ...shuffle]);
    expect(chess.checkOutcome(s)).toMatchObject({ status: 'DRAW', reason: 'threefold_repetition' });
  });

  it('resign', () => {
    const s = act(start(), B, { type: 'resign' });
    expect(chess.checkOutcome(s)).toEqual({ status: 'WIN', winnerIds: [W], reason: 'resign' });
  });

  it('draw offer flow', () => {
    let s = start();
    expect(code(s, B, { type: 'accept_draw' })).toBe('NO_DRAW_OFFER');
    s = act(s, W, { type: 'offer_draw' });
    expect(code(s, W, { type: 'offer_draw' })).toBe('BAD_ACTION');
    expect(code(s, W, { type: 'accept_draw' })).toBe('NO_DRAW_OFFER');
    const declined = act(s, B, { type: 'decline_draw' });
    expect(declined.drawOffer).toBeNull();
    // offer survives the offerer's own move, a move by the offeree declines
    s = act(s, W, mv('e2e4'));
    expect(s.drawOffer).toBe(W);
    expect(act(s, B, mv('e7e5')).drawOffer).toBeNull();
    const agreed = act(s, B, { type: 'accept_draw' });
    expect(chess.checkOutcome(agreed)).toMatchObject({ status: 'DRAW', reason: 'agreed_draw' });
    // mutual offers agree
    const mutual = act(s, B, { type: 'offer_draw' });
    expect(chess.checkOutcome(mutual)).toMatchObject({ status: 'DRAW', reason: 'agreed_draw' });
  });

  it('clock deduction and increment', () => {
    let s = start({ minutes: 1, increment: 2 }, 0);
    expect(chess.nextDeadline!(s)).toBe(60_000);
    s = act(s, W, mv('e2e4'), 10_000);
    expect(s.clocks).toEqual({ white: 52_000, black: 60_000, turnStartedAt: 10_000 });
    expect(chess.nextDeadline!(s)).toBe(70_000);
    s = act(s, B, mv('e7e5'), 15_000);
    expect(s.clocks).toEqual({ white: 52_000, black: 57_000, turnStartedAt: 15_000 });
    expect(chess.getPublicState(s).clocks.running).toBe(true);
  });

  it('timeout loses; move after flag is a timeout; early alarm is ignored', () => {
    const s = start({ minutes: 1 }, 0);
    expect(chess.onTimeout!(s, ctx(59_999))).toBe(s);
    const t = chess.onTimeout!(s, ctx(60_000));
    expect(chess.checkOutcome(t)).toEqual({ status: 'WIN', winnerIds: [B], reason: 'timeout' });
    expect(t.clocks.white).toBe(0);
    expect(chess.getPublicState(t).clocks.running).toBe(false);
    const late = chess.applyAction(s, W, mv('e2e4'), ctx(61_000));
    expect(chess.checkOutcome(late)).toMatchObject({ winnerIds: [B], reason: 'timeout' });
    expect(late.moves).toEqual([]);
  });

  it('timeout is a draw when the opponent cannot mate', () => {
    const s = fromFen('k7/8/8/8/8/8/1n6/K6R w - - 0 1', { minutes: 1 }); // black: K+N only
    const t = chess.onTimeout!(s, ctx(1000 + 60_000));
    expect(chess.checkOutcome(t)).toMatchObject({ status: 'DRAW', reason: 'timeout' });
  });

  it('leave forfeits', () => {
    const s = chess.onPlayerLeave!(start(), W, ctx());
    expect(chess.checkOutcome(s)).toEqual({ status: 'WIN', winnerIds: [B], reason: 'forfeit' });
    expect(chess.onPlayerLeave!(s, B, ctx())).toBe(s);
  });

  it('does not mutate input state', () => {
    const s = start();
    const snap = JSON.stringify(s);
    act(s, W, mv('e2e4'));
    act(s, W, { type: 'offer_draw' });
    act(s, W, { type: 'resign' });
    chess.onTimeout!(s, ctx(10 ** 9));
    chess.onPlayerLeave!(s, B, ctx());
    expect(JSON.stringify(s)).toBe(snap);
  });

  it('legalMoves helper', () => {
    expect(legalMoves(start().fen)).toHaveLength(20);
    expect(legalMoves('k7/4P3/8/8/8/8/8/K7 w - - 0 1').filter((m) => m.to === 'e8').map((m) => m.promotion).sort())
      .toEqual(['b', 'n', 'q', 'r']);
  });
});
