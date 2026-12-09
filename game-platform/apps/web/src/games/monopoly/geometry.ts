/** Flat board layout as fractions of the board (0..1 from the top-left). Tile 0 is the bottom-right corner. */
/** A corner is CORNER side squares wide; must match the `2fr` columns in monopoly.module.css. */
export const CORNER = 2;
const C = CORNER / (9 + 2 * CORNER);
const S = 1 / (9 + 2 * CORNER);

export interface Rect { x: number; y: number; w: number; h: number }

export function tileRect(i: number): Rect {
  const k = i % 10;
  const far = 1 - C;
  if (k === 0) return { x: i === 0 || i === 30 ? far : 0, y: i <= 10 ? far : 0, w: C, h: C };
  if (i < 10) return { x: far - k * S, y: far, w: S, h: C };
  if (i < 20) return { x: 0, y: far - k * S, w: C, h: S };
  if (i < 30) return { x: C + (k - 1) * S, y: 0, w: S, h: C };
  return { x: far, y: C + (k - 1) * S, w: C, h: S };
}

/** Centre (x, y) of token `slot` of `count` sharing tile i: two across the short side, rows along the long one. */
export function tokenSpot(i: number, slot: number, count: number): [number, number] {
  const r = tileRect(i);
  const cols = count > 1 ? 2 : 1;
  const rows = Math.ceil(count / cols);
  const a = cols === 1 ? 0.5 : slot % 2 ? 0.73 : 0.27;
  const b = rows === 1 ? 0.5 : 0.22 + (0.56 * Math.floor(slot / cols)) / (rows - 1);
  return r.w <= r.h ? [r.x + a * r.w, r.y + b * r.h] : [r.x + b * r.w, r.y + a * r.h];
}

/** Squares a token passes on the way; long jumps and jail go straight there. */
export function walkPath(from: number, to: number, jailed = false): number[] {
  const dist = (to - from + 40) % 40;
  if (!dist) return [];
  if (jailed || dist > 12) return [to];
  return Array.from({ length: dist }, (_, k) => (from + k + 1) % 40);
}
