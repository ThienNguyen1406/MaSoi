import { describe, expect, it } from 'vitest';
import { TILES } from '@gp/shared/games/monopoly/index';
import { tileRect, tokenSpot, walkPath } from './geometry';
import { PLACES } from './theme';

describe('monopoly board geometry', () => {
  it('tiles the board edge without overlaps, clockwise from the bottom-right', () => {
    const area = TILES.reduce((sum, _, i) => sum + tileRect(i).w * tileRect(i).h, 0);
    expect(area).toBeCloseTo(1 - (9 / 13) ** 2);
    expect(tileRect(0).x + tileRect(0).w).toBeCloseTo(1);
    expect(tileRect(1).x + tileRect(1).w).toBeCloseTo(tileRect(0).x);
    expect(tileRect(20)).toMatchObject({ x: 0, y: 0 });
    expect(tileRect(39).y + tileRect(39).h).toBeCloseTo(tileRect(0).y);
  });
  it('walks square by square past Start, jumps to jail', () => {
    expect(walkPath(38, 2)).toEqual([39, 0, 1, 2]);
    expect(walkPath(30, 10, true)).toEqual([10]);
    expect(walkPath(2, 39)).toEqual([39]);
    expect(walkPath(5, 5)).toEqual([]);
  });
  it('keeps six tokens inside their tile', () => {
    for (const i of [1, 11, 0, 25, 35]) {
      const r = tileRect(i);
      for (let k = 0; k < 6; k++) {
        const [x, y] = tokenSpot(i, k, 6);
        expect(x).toBeGreaterThan(r.x);
        expect(x).toBeLessThan(r.x + r.w);
        expect(y).toBeGreaterThan(r.y);
        expect(y).toBeLessThan(r.y + r.h);
      }
    }
  });
  it('has a board label and picture for every tile', () => {
    for (const t of TILES) if (t.type !== 'start' && t.type !== 'jail' && t.type !== 'free-parking' && t.type !== 'go-to-jail') expect(PLACES[t.name], t.name).toBeDefined();
  });
});
