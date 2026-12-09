import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { die, dieRest } from './models';

describe('3D die', () => {
  it('lands with exactly the server value on top, whatever the yaw', () => {
    const mesh = die();
    // Pips are added face by face in value order after the cube: 1, 2, 3, 4, 5, 6.
    let at = 1;
    for (let v = 1; v <= 6; v++) {
      const pips = mesh.children.slice(at, (at += v));
      const rest = dieRest(v, 0.7);
      for (const p of pips) expect(new Vector3().copy(p.position).applyQuaternion(rest).y).toBeCloseTo(0.41);
    }
  });
});
