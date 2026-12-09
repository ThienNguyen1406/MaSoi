// Synthesized SFX via Web Audio (no audio files). Cosmetic only; failures never break play.
const MASTER_VOLUME = 0.25;
const MIN_INTERVAL_MS = 60;
const KEY = 'gp-game-sound';
const LEGACY_KEY = 'gp-uno-sound';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
const lastPlayed = new Map<string, number>();

function ensureContext(): AudioContext | null {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = MASTER_VOLUME;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function tone(opts: { freq: number; at?: number; duration?: number; peak?: number; type?: OscillatorType; slideTo?: number }) {
  const { freq, at = 0, duration = 0.15, peak = 0.5, type = 'sine', slideTo } = opts;
  const c = ctx!;
  const t0 = c.currentTime + at;
  const osc = c.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + duration);
  const gain = c.createGain();
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(peak, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
  osc.connect(gain).connect(master!);
  osc.start(t0);
  osc.stop(t0 + duration + 0.05);
}

function noise(opts: { at?: number; duration?: number; peak?: number; filterFreq?: number; filterType?: BiquadFilterType }) {
  const { at = 0, duration = 0.08, peak = 0.8, filterFreq = 3000, filterType = 'bandpass' } = opts;
  const c = ctx!;
  if (!noiseBuf) {
    const len = Math.floor(c.sampleRate * 0.3);
    noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }
  const t0 = c.currentTime + at;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const filter = c.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.value = filterFreq;
  const gain = c.createGain();
  gain.gain.setValueAtTime(peak, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
  src.connect(filter).connect(gain).connect(master!);
  src.start(t0, Math.random() * 0.15);
  src.stop(t0 + duration + 0.05);
}

const RECIPES = {
  draw: () => noise({ duration: 0.07, peak: 0.9, filterFreq: 3500 }),
  play: () => {
    noise({ duration: 0.09, peak: 1, filterFreq: 1100, filterType: 'lowpass' });
    tone({ freq: 150, duration: 0.12, peak: 0.7, slideTo: 55 });
  },
  turn: () => {
    tone({ freq: 660, duration: 0.12, peak: 0.45 });
    tone({ freq: 880, at: 0.1, duration: 0.2, peak: 0.45 });
  },
  uno: () => {
    tone({ freq: 523, duration: 0.1, peak: 0.55, type: 'triangle' });
    tone({ freq: 659, at: 0.09, duration: 0.1, peak: 0.55, type: 'triangle' });
    tone({ freq: 784, at: 0.18, duration: 0.22, peak: 0.55, type: 'triangle' });
  },
  buzz: () => tone({ freq: 110, duration: 0.2, peak: 0.3, type: 'square', slideTo: 85 }),
  invalid: () => tone({ freq: 180, duration: 0.12, peak: 0.35, type: 'sawtooth', slideTo: 120 }),
  tap: () => tone({ freq: 420, duration: 0.06, peak: 0.25, type: 'triangle' }),
  dice: () => {
    noise({ duration: 0.05, peak: 0.7, filterFreq: 2000 });
    tone({ freq: 240, duration: 0.08, peak: 0.35, slideTo: 180 });
    tone({ freq: 320, at: 0.07, duration: 0.1, peak: 0.3, slideTo: 200 });
  },
  win: () => [523, 659, 784, 1047].forEach((freq, i) => tone({ freq, at: i * 0.13, duration: i === 3 ? 0.55 : 0.16, peak: 0.5, type: 'triangle' })),
  lose: () => {
    tone({ freq: 392, duration: 0.25, peak: 0.4, type: 'triangle' });
    tone({ freq: 262, at: 0.22, duration: 0.4, peak: 0.4, type: 'triangle' });
  },
};
export type GameSound = keyof typeof RECIPES;

function readEnabled(): boolean {
  try {
    if (localStorage.getItem(KEY) === '1') return true;
    if (localStorage.getItem(LEGACY_KEY) === '1') {
      localStorage.setItem(KEY, '1');
      return true;
    }
  } catch { /* storage unavailable */ }
  return false;
}

export const gameSfx = {
  enabled: readEnabled,
  setEnabled(on: boolean) {
    try {
      localStorage.setItem(KEY, on ? '1' : '0');
    } catch { /* storage unavailable */ }
    if (on) ensureContext();
  },
  unlock() {
    if (gameSfx.enabled()) ensureContext();
  },
  play(name: GameSound) {
    if (!gameSfx.enabled()) return;
    const now = Date.now();
    if (now - (lastPlayed.get(name) ?? 0) < MIN_INTERVAL_MS) return;
    lastPlayed.set(name, now);
    try {
      const c = ensureContext();
      if (!c || c.state !== 'running') return;
      RECIPES[name]();
    } catch { /* cosmetic */ }
  },
};