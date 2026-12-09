/** The 3D die. Face layout and orientation follow g-rtejaskumar/Monopoly-Board-Game src/three/models.tsx. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

type V = [number, number, number];

export const DIE = 0.82;
const DIE_GEO = new RoundedBoxGeometry(DIE, DIE, DIE, 4, 0.15);
const PIP_GEO = new THREE.SphereGeometry(1, 16, 10);
const BODY = new THREE.MeshStandardMaterial({ color: '#fffdf6', roughness: 0.45 });
const ONE = new THREE.MeshStandardMaterial({ color: '#ff2d6a', roughness: 0.5 });
const PIP = new THREE.MeshStandardMaterial({ color: '#2a1b78', roughness: 0.5 });

/** Face normal of each value, and the rotation that turns it up. */
const FACES: Record<number, { n: V; up: V }> = {
  1: { n: [0, 1, 0], up: [0, 0, 0] },
  6: { n: [0, -1, 0], up: [Math.PI, 0, 0] },
  3: { n: [1, 0, 0], up: [0, 0, Math.PI / 2] },
  4: { n: [-1, 0, 0], up: [0, 0, -Math.PI / 2] },
  2: { n: [0, 0, 1], up: [-Math.PI / 2, 0, 0] },
  5: { n: [0, 0, -1], up: [Math.PI / 2, 0, 0] },
};
const PIPS: [number, number][][] = [
  [], [[0, 0]], [[-1, -1], [1, 1]], [[-1, -1], [0, 0], [1, 1]], [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
];

export function die(): THREE.Group {
  const g = new THREE.Group();
  const cube = new THREE.Mesh(DIE_GEO, BODY);
  cube.castShadow = true;
  g.add(cube);
  for (let v = 1; v <= 6; v++) {
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...FACES[v]!.n));
    for (const [a, b] of PIPS[v]!) {
      const pip = new THREE.Mesh(PIP_GEO, v === 1 ? ONE : PIP);
      const r = v === 1 ? 0.13 : 0.082;
      pip.scale.set(r, r, 0.025);
      pip.position.set(a * 0.21, b * 0.21, DIE / 2).applyQuaternion(q);
      pip.quaternion.copy(q);
      g.add(pip);
    }
  }
  return g;
}

/** Resting rotation showing `value` on top, turned `yaw` about the vertical. */
export const dieRest = (value: number, yaw: number): THREE.Quaternion =>
  new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
    .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...FACES[value]!.up)));
