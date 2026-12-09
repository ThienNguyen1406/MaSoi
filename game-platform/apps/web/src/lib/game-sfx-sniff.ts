import type { GameSound } from './game-sfx';

export interface SfxCtx {
  myUserId: string;
  /** Seat order user ids (index = seat). */
  playerIds: string[];
}

function asObj(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
}

function userAtSeat(index: number, ctx: SfxCtx): string | null {
  return ctx.playerIds[index] ?? null;
}

function resolveTurn(raw: unknown, ctx: SfxCtx): string | null {
  if (typeof raw === 'string') return raw;
  if (typeof raw === 'number' && Number.isInteger(raw)) return userAtSeat(raw, ctx);
  return null;
}

function readTurn(state: Record<string, unknown>, ctx: SfxCtx): string | null {
  if (typeof state.turn === 'string') return state.turn;
  const cp = state.currentPlayer ?? state.current;
  const fromRoot = resolveTurn(cp, ctx);
  if (fromRoot) return fromRoot;
  const view = asObj(state.view);
  if (view) {
    const fromView = resolveTurn(view.currentPlayer ?? view.current ?? view.turn, ctx);
    if (fromView) return fromView;
  }
  return null;
}

function readWinner(state: Record<string, unknown>, ctx: SfxCtx): string | null {
  const rank = state.ranking;
  if (Array.isArray(rank) && typeof rank[0] === 'string') return rank[0];
  const w = state.winner ?? state.winnerId;
  if (typeof w === 'string') return w;
  if (typeof w === 'number' && Number.isInteger(w)) return userAtSeat(w, ctx);
  const view = asObj(state.view);
  if (view?.winner != null) return resolveTurn(view.winner, ctx);
  const out = asObj(state.outcome);
  if (out?.status === 'WIN' && Array.isArray(out.winnerIds) && typeof out.winnerIds[0] === 'string') return out.winnerIds[0];
  return null;
}

/** Map one public-state transition to sounds (first paint stays silent). */
export function sniffGameSfx(prev: unknown, next: unknown, ctx: SfxCtx): GameSound[] {
  const n = asObj(next);
  if (!n) return [];
  const p = asObj(prev);
  const out: GameSound[] = [];

  const winner = readWinner(n, ctx);
  const prevWinner = p ? readWinner(p, ctx) : null;
  if (winner && winner !== prevWinner) {
    out.push(winner === ctx.myUserId ? 'win' : 'lose');
  } else if (n.finished && !p?.finished && !winner) {
    out.push('win');
  }

  const turn = readTurn(n, ctx);
  const prevTurn = p ? readTurn(p, ctx) : null;
  if (turn && turn !== prevTurn && turn === ctx.myUserId) out.push('turn');

  const ev = asObj(n.lastEvent);
  const prevEv = asObj(p?.lastEvent);
  if (ev && ev !== prevEv && typeof ev.kind === 'string') {
    const k = ev.kind;
    if (k === 'play' || k === 'card' || k === 'place' || k === 'move') out.push('play');
    else if (k === 'draw') out.push('draw');
    else if (k === 'pass') out.push('tap');
    else if (k === 'roll' || k === 'dice') out.push('dice');
    else if (k === 'catch' || k === 'invalid' || k === 'reject') out.push('invalid');
  }

  const view = asObj(n.view);
  const prevView = asObj(p?.view);
  if (view && view !== prevView) {
    const vTurn = resolveTurn(view.currentPlayer ?? view.current, ctx);
    const vPrevTurn = prevView ? resolveTurn(prevView.currentPlayer ?? prevView.current, ctx) : null;
    if (vTurn && vTurn !== vPrevTurn && vTurn === ctx.myUserId) out.push('turn');
    const vw = view.winner;
    const pvw = prevView?.winner;
    if (vw != null && vw !== pvw) {
      const wid = resolveTurn(vw, ctx);
      if (wid) out.push(wid === ctx.myUserId ? 'win' : 'lose');
    }
    if (view.diceRoll && view.diceRoll !== prevView?.diceRoll) out.push('dice');
    if (view.lastSound === 'card' || view.lastSound === 'play') out.push('play');
  }

  return out;
}