/** Two 3D dice on a transparent canvas over the felt. Renders only while they tumble, to spare phone batteries. */
import * as THREE from 'three';
import { DIE, die, dieRest } from './models';

const ROLL_MS = 1000; // View.tsx starts the token walk after this
const AT: [number, number][] = [[-0.6, 0.05], [0.6, -0.05]];
const YAW = [0.3, -0.35];
const ease = (p: number) => 1 - (1 - p) ** 3;

export class DiceScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(28, 2, 1, 50);
  private dice = [die(), die()];
  private observer: ResizeObserver;
  private frame = 0;
  private start = 0;
  private from = YAW.map((y) => dieRest(1, y));

  constructor(private el: HTMLElement, private reduced: boolean, onLost: () => void) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer = renderer;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    const dom = renderer.domElement;
    dom.setAttribute('aria-hidden', 'true');
    dom.style.cssText = 'display:block;width:100%;height:100%;pointer-events:none';
    el.appendChild(dom);

    this.scene.add(new THREE.HemisphereLight('#ffffff', '#7fd8b8', 2.2));
    const sun = new THREE.DirectionalLight('#fff1d6', 1.6);
    sun.position.set(-2, 8, 3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(512, 512);
    sun.shadow.radius = 4;
    Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 20 });
    this.scene.add(sun);
    // Invisible floor that only shows the dice shadows on the felt below.
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.ShadowMaterial({ opacity: 0.35 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor, ...this.dice);

    this.camera.position.set(0, 4.4, 1.85);
    this.camera.lookAt(0, 0, 0.1);
    dom.addEventListener('webglcontextlost', (e) => { e.preventDefault(); onLost(); });
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(el);
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.el;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.kick();
  }

  private kick() {
    if (!this.frame) this.frame = requestAnimationFrame(this.tick);
  }

  private tick = () => {
    this.frame = 0;
    const p = this.start ? Math.min((performance.now() - this.start) / ROLL_MS, 1) : 1;
    this.dice.forEach((d, i) => this.place(d, i, p));
    this.renderer.render(this.scene, this.camera);
    if (p < 1) this.kick();
  };

  /** Fall in from the near side and bounce; the spin unwinds to exactly the server's face. */
  private place(d: THREE.Group, i: number, p: number) {
    const [x, z] = AT[i]!;
    const q = Math.min(p * (1.1 - i * 0.1), 1); // the first die lands a little sooner
    const e = ease(q);
    const bounce = q < 0.5 ? 1.4 * (1 - (q / 0.5) ** 2) : Math.abs(Math.sin(((q - 0.5) / 0.5) * Math.PI * 2)) * 0.35 * (1 - q);
    d.position.set(x + (i ? 1.4 : -1.4) * (1 - e), DIE / 2 + bounce, z + 1.1 * (1 - e));
    const axis = new THREE.Vector3(1, i ? -0.7 : 0.6, i ? 0.4 : -0.5).normalize();
    d.quaternion.setFromAxisAngle(axis, (1 - e) * Math.PI * 6).multiply(this.from[i]!);
  }

  /** Show the server's values; tumble only for a new roll. */
  show(values: readonly number[], roll: boolean) {
    this.from = this.dice.map((_, i) => dieRest(values[i] || 1, YAW[i]!));
    this.start = roll && !this.reduced ? performance.now() : 0;
    this.kick();
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
