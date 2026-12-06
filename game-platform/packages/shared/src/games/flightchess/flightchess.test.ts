import { describe, expect, it } from 'vitest';
import type { Rng } from '../../rng';
import { cellOf, flightchess as e, GOAL, legalMoves, STABLE, type CaNguaState } from './index';

/** Rng that returns the given dice faces in order (int(6) + 1 = face). */
const dice = (...faces: number[]): Rng => ({ int: () => faces.shift()! - 1 });
const ctx = (...faces: number[]) => ({ now: 1000, rng: dice(...faces) });
const start = (n = 2) => e.createInitialState({ playerIds: ['a', 'b', 'c', 'd'].slice(0, n), settings: {} }, ctx());
const withHorses = (s: CaNguaState, seat: number, horses: number[]): CaNguaState => ({
  ...s,
  seats: s.seats.map((x, i) => (i === seat ? { ...x, horses } : x)),
});
const roll = (s: CaNguaState, id: string, face: number) => e.applyAction(s, id, { type: 'roll' }, ctx(face));
const move = (s: CaNguaState, id: string, horse: number) => e.applyAction(s, id, { type: 'move', horse }, ctx());

describe('cờ cá ngựa', () => {
  it('starts with every horse in the stable and seat 0 to roll', () => {
    const s = start(4);
    expect(s.seats.map((x) => x.color)).toEqual(['red', 'blue', 'green', 'yellow']);
    expect(s.seats.every((x) => x.horses.every((p) => p === STABLE))).toBe(true);
    expect(e.getPublicState(s).turnId).toBe('a');
  });

  it('leaves the stable only on 1 or 6; otherwise the turn passes', () => {
    const passed = roll(start(), 'a', 3);
    expect(passed.last?.passed).toBe(true);
    expect(e.getPublicState(passed).turnId).toBe('b');

    const s = roll(start(), 'a', 1);
    expect(s.phase).toBe('move');
    expect(s.legal).toEqual([0, 1, 2, 3]);
    const moved = move(s, 'a', 2);
    expect(moved.seats[0]!.horses[2]).toBe(0);
    expect(e.getPublicState(moved).turnId).toBe('b');
  });

  it('a 6 gives another roll, even with no legal move', () => {
    const s = move(roll(start(), 'a', 6), 'a', 0);
    expect(e.getPublicState(s).turnId).toBe('a');
    const blocked = withHorses(start(), 0, [GOAL, GOAL, GOAL, GOAL - 2]);
    expect(e.getPublicState(roll(blocked, 'a', 6)).turnId).toBe('a');
  });

  it('kicks an opponent back to its stable, and cannot land on its own horse', () => {
    // Seat 1 enters at cell 12; seat 0 at progress 10 + 2 lands on cell 12.
    let s = withHorses(start(), 1, [0, STABLE, STABLE, STABLE]);
    s = withHorses(s, 0, [10, STABLE, STABLE, STABLE]);
    expect(cellOf(1, 0)).toBe(cellOf(0, 12));
    s = roll(s, 'a', 2);
    const kicked = move(s, 'a', 0);
    expect(kicked.seats[0]!.horses[0]).toBe(12);
    expect(kicked.seats[1]!.horses[0]).toBe(STABLE);
    expect(kicked.last?.kicked).toEqual([{ playerId: 'b', horse: 0 }]);

    const own = roll(withHorses(start(), 0, [10, 12, STABLE, STABLE]), 'a', 2);
    expect(own.legal).toEqual([1]); // horse 0 would land on own horse 1
  });

  it('home column needs an exact roll and does not kick', () => {
    const seats = [{ id: 'a', color: 'red' as const, horses: [GOAL - 2, STABLE, STABLE, STABLE], left: false }];
    expect(legalMoves(seats, 0, 3)).toEqual([]);
    expect(legalMoves(seats, 0, 2)).toEqual([0]);
    expect(cellOf(0, GOAL - 2)).toBeNull();
  });

  it('wins with all four horses on the goal', () => {
    const s = roll(withHorses(start(), 0, [GOAL, GOAL, GOAL, GOAL - 4]), 'a', 4);
    const won = move(s, 'a', 3);
    expect(won.winner).toBe('a');
    expect(e.checkOutcome(won)).toMatchObject({ status: 'WIN', winnerIds: ['a'], scores: { a: 4, b: 0 } });
    expect(e.validateAction(won, 'b', { type: 'roll' }, ctx()).ok).toBe(false);
  });

  it('rejects bad input and out-of-turn actions', () => {
    const s = start();
    expect(e.validateAction(s, 'b', { type: 'roll' }, ctx()).ok).toBe(false);
    expect(e.validateAction(s, 'a', { type: 'move', horse: 0 }, ctx()).ok).toBe(false);
    expect(e.validateAction(s, 'a', { type: 'move', horse: 9 }, ctx()).ok).toBe(false);
    expect(e.validateAction(s, 'a', { type: 'hack' }, ctx()).ok).toBe(false);
  });

  it('timeout rolls, then moves the furthest legal horse', () => {
    let s = withHorses(start(), 0, [5, 20, STABLE, STABLE]);
    s = e.onTimeout!(s, ctx(3));
    expect(s.phase).toBe('move');
    s = e.onTimeout!(s, ctx());
    expect(s.seats[0]!.horses).toEqual([5, 23, STABLE, STABLE]);
  });

  it('a player leaving hands the win to the last one standing', () => {
    const three = e.onPlayerLeave!(start(3), 'a', ctx());
    expect(e.getPublicState(three).turnId).toBe('b');
    const done = e.onPlayerLeave!(three, 'b', ctx());
    expect(done.winner).toBe('c');
  });
});
