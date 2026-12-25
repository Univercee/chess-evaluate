import type { Body, Emotion } from './spiritModel';

/**
 * The strong emotions' bursts: entering one with a jolt plays, for about a second, an extra motion of
 * the spirit and its own elements, each emotion in its own color: rage crouches, flashes and the
 * needles of his fur turn into flames (in the fur's shader), tongues and embers flying off them, elation
 * hops and throws golden sparks on landing, terror shivers and ices over
 * (the frost is in the fur's shader) flinging ice shards, shock jumps and freezes while a violet wave
 * runs over his fur, lining the strands up like iron filings at a magnet, and revulsion recoils while
 * soft sickly green blots spread and crawl over him and his fur. Then the strong pose stays on its own until it fades.
 * Pure (no DOM): spiritModel.ts steps it, spiritRender.ts draws it. Units as in spiritModel.ts.
 */

export type BurstKind = 'elation' | 'terror' | 'rage' | 'shock' | 'revulsion';

const KINDS: ReadonlySet<Emotion> = new Set<BurstKind>(['elation', 'terror', 'rage', 'shock', 'revulsion']);

export function isBurstKind(emotion: Emotion): emotion is BurstKind {
  return KINDS.has(emotion);
}

/** A burst's length, s: every envelope below is back to zero by then */
export const BURST_S = 1.5;
/** The most particles alive at once */
export const FX_CAP = 96;
/** One hop of elation, s (two of them) */
const HOP_S = 0.38;
const R = 0.56; // BODY_RADIUS, not imported: spiritModel imports this module

export interface FxParticle {
  kind: BurstKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  /** Rage's: 0 an ember, 1 a tongue of fire peeling off the pillar */
  variant: number;
}

export function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** How the burst changes the body: dx, dy added, sx, sy multiplied, shake added to the trembling,
 *  still (0..1) holds back the bob and the breath */
export interface BurstMotion {
  dx: number;
  dy: number;
  sx: number;
  sy: number;
  shake: number;
  still: number;
}

const pulse = (t: number, at: number, w: number) => Math.exp(-(((t - at) / w) ** 2));
/** The direction he recoils in from revulsion: towards where he looks (away from the disgusting thing) */
const recoilSide = (lookX: number) => (lookX <= 0 ? -1 : 1);
const frost = (t: number) => smoothstep(0, 0.45, t) * (1 - smoothstep(1, BURST_S, t));

export function burstMotion(kind: BurstKind | null, t: number, lookX: number): BurstMotion {
  const m: BurstMotion = { dx: 0, dy: 0, sx: 1, sy: 1, shake: 0, still: 0 };
  switch (kind) {
    case 'elation': {
      const env = smoothstep(0, 0.06, t) * (1 - smoothstep(2 * HOP_S, 2 * HOP_S + 0.2, t));
      const u = t < 2 * HOP_S ? (t % HOP_S) / HOP_S : 0;
      const up = Math.sin(Math.PI * u);
      const squash = Math.pow(1 - up, 6) * env;
      m.dy = 0.11 * up;
      m.sy = 1 - 0.13 * squash + 0.06 * up;
      m.sx = 1 + 0.11 * squash - 0.03 * up;
      m.still = env;
      break;
    }
    case 'terror': {
      const shrink = smoothstep(0, 0.15, t) * (1 - smoothstep(1, BURST_S, t));
      m.shake = 0.02 * smoothstep(0, 0.03, t) * (1 - smoothstep(0.35, 0.6, t));
      m.sx = m.sy = 1 - 0.07 * shrink;
      m.still = smoothstep(0.3, 0.6, t) * (1 - smoothstep(1, BURST_S, t));
      break;
    }
    case 'rage': {
      // crouches, then swells as the fire bursts out, trembling while it burns
      const crouch = smoothstep(0, 0.1, t) * (1 - smoothstep(0.1, 0.16, t));
      const swell = pulse(t, 0.2, 0.08) + 0.5 * pulse(t, 0.6, 0.09);
      m.sx = 1 + 0.07 * crouch + 0.08 * swell;
      m.sy = 1 - 0.1 * crouch + 0.08 * swell;
      m.shake = 0.01 * swell + 0.005 * rageFire(t);
      break;
    }
    case 'shock': {
      const hold = smoothstep(0, 0.1, t) * (1 - smoothstep(0.55, 0.95, t));
      m.dy = 0.09 * hold;
      m.sy = 1 + 0.05 * hold;
      m.sx = 1 - 0.03 * hold;
      m.still = hold;
      break;
    }
    case 'revulsion': {
      const r = smoothstep(0, 0.12, t) * (1 - smoothstep(0.7, 1.4, t));
      m.dx = recoilSide(lookX) * 0.07 * r;
      m.sx = 1 + 0.035 * Math.sin(t * 45) * r;
      break;
    }
  }
  return m;
}

/** The fur's effect in the shader: [mode, k]: 1 = frost (k its strength), 2 = the magnet wave (k
 *  how far it has run, 0..1), 3 = rage's fur of flames (k its strength), 4 = revulsion's green blots
 *  (k how far they have spread); 0 = none */
export function furEffect(kind: BurstKind | null, t: number): [number, number] {
  if (kind === 'terror') return [1, frost(t)];
  if (kind === 'rage') {
    const k = rageFire(t);
    return k > 0.005 ? [3, k] : [0, 0];
  }
  if (kind === 'revulsion') {
    const k = smoothstep(0.05, 0.35, t) * (1 - smoothstep(0.9, 1.5, t));
    return k > 0.005 ? [4, k] : [0, 0];
  }
  if (kind === 'shock') {
    const p = (t - 0.05) / 0.9;
    if (p > 0 && p < 1) return [2, p];
  }
  return [0, 0];
}

/** How far rage's fire has taken his fur, 0..1: the needles catch, burn, then go back to ink */
export function rageFire(t: number): number {
  return smoothstep(0.1, 0.25, t) * (1 - smoothstep(0.9, 1.3, t));
}

/** Rage's white flash as it catches fire, 0..1 */
export function rageFlash(kind: BurstKind | null, t: number): number {
  return kind === 'rage' ? pulse(t, 0.13, 0.05) : 0;
}

/** How much rage flares the eyes' fire up, 0..1 */
export function eyeFlare(kind: BurstKind | null, t: number): number {
  return kind === 'rage' ? smoothstep(0, 0.1, t) * (1 - smoothstep(0.8, 1.3, t)) : 0;
}

/** The magnet wave's front, in body radii along the body's x */
function waveFront(t: number): number {
  return -1.2 + 2.4 * ((t - 0.05) / 0.9);
}

export class SpiritFx {
  /** The burst playing, null when none */
  kind: BurstKind | null = null;
  /** Seconds since it started */
  t = 0;
  readonly particles: FxParticle[] = [];
  /** Emission left over from the last step, per emitter */
  private acc = [0, 0];

  start(kind: BurstKind) {
    this.kind = kind;
    this.t = 0;
    this.acc = [0, 0];
  }

  /** Ends the emission; live particles finish their life */
  stop() {
    this.kind = null;
  }

  clear() {
    this.kind = null;
    this.particles.length = 0;
  }

  step(dt: number, body: Body, lookX: number, random: () => number) {
    if (this.kind) {
      const t0 = this.t;
      this.t += dt;
      this.emit(this.kind, t0, this.t, dt, body, lookX, random);
      if (this.t >= BURST_S) this.kind = null;
    }
    const ps = this.particles;
    let n = 0;
    for (const p of ps) {
      p.age += dt;
      if (p.age >= p.life) continue;
      switch (p.kind) {
        case 'rage':
          if (p.variant) p.vy += 0.6 * dt;
          else {
            // embers drift slowly, swaying
            const d = Math.exp(-1.5 * dt);
            p.vx = p.vx * d + Math.sin(p.y * 7 + p.age * 5) * 0.15 * dt;
            p.vy = p.vy * d + 0.08 * dt;
          }
          break;
        case 'elation':
          p.vy -= 2.2 * dt;
          break;
        case 'terror':
          p.vy -= 2 * dt;
          break;
        case 'shock': {
          const d = Math.exp(-4 * dt);
          p.vx *= d;
          p.vy *= d;
          break;
        }
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      ps[n++] = p;
    }
    ps.length = n;
  }

  private emit(kind: BurstKind, t0: number, t1: number, dt: number, b: Body, lookX: number, rnd: () => number) {
    const push = (x: number, y: number, vx: number, vy: number, life: number, size: number, variant = 0) => {
      if (this.particles.length < FX_CAP) this.particles.push({ kind, x, y, vx, vy, age: 0, life, size, variant });
    };
    /** A point of the body's outline, at angle a, f of its radius out */
    const at = (a: number, f = 1): [number, number] => [b.x + Math.cos(a) * R * f * b.sx, b.y + Math.sin(a) * R * f * b.sy];
    /** How many to emit now at `rate` per second within [from, to) of the burst */
    const steady = (rate: number, from: number, to: number, emitter = 0) => {
      if (t1 <= from || t0 >= to) return 0;
      this.acc[emitter] += rate * dt;
      const n = Math.floor(this.acc[emitter]);
      this.acc[emitter] -= n;
      return n;
    };
    const crossed = (time: number) => t0 < time && t1 >= time;
    switch (kind) {
      case 'rage': {
        // tongues of fire off the needles' tips, rising, more off the top
        for (let i = steady(60 * rageFire(t1), 0.12, 1.25); i > 0; i--) {
          const a = Math.PI / 2 + (rnd() * 2 - 1) * (rnd() < 0.6 ? 1.2 : Math.PI);
          const [x, y] = at(a, 1.05);
          push(x, y, Math.cos(a) * 0.12, 0.35 + rnd() * 0.3, 0.3 + rnd() * 0.2, 0.06 + rnd() * 0.04, 1);
        }
        // embers drifting off, a burst of them as the fire dies down
        const embers = steady(22, 0.25, 1.2, 1) + (crossed(0.95) ? 16 : 0);
        for (let i = embers; i > 0; i--) {
          const [x, y] = at(rnd() * Math.PI * 2, 0.8 + 0.3 * rnd());
          push(x, y, (rnd() * 2 - 1) * 0.45, 0.1 + rnd() * 0.4, 0.7 + rnd() * 0.5, 0.02 + rnd() * 0.012);
        }
        break;
      }
      case 'elation':
        for (const landing of [HOP_S, 2 * HOP_S]) {
          if (!crossed(landing)) continue;
          for (let i = 0; i < 9; i++) {
            const side = i % 2 ? 1 : -1;
            const a = -Math.PI / 2 + side * (0.6 + rnd() * 0.7);
            const [x, y] = at(a, 0.9);
            push(x, y, side * (0.5 + rnd() * 0.6), 0.6 + rnd() * 0.7, 0.5 + rnd() * 0.3, 0.035 + rnd() * 0.02);
          }
        }
        break;
      case 'terror':
        for (const [time, count] of [[0.01, 8], [0.25, 5]] as const) {
          if (!crossed(time)) continue;
          for (let i = 0; i < count; i++) {
            const side = i % 2 ? 1 : -1;
            const a0 = rnd() * 1.2 - 0.5;
            const a = side > 0 ? a0 : Math.PI - a0;
            const [x, y] = at(a);
            const v = 0.7 + rnd() * 0.5;
            push(x, y, Math.cos(a) * v, Math.sin(a) * v + 0.3, 0.6 + rnd() * 0.3, 0.04 + rnd() * 0.02);
          }
        }
        break;
      case 'shock':
        for (let i = steady(50, 0.05, 0.95); i > 0; i--) {
          const u = waveFront(t1);
          if (Math.abs(u) >= 1) continue;
          const up = rnd() < 0.5 ? 1 : -1;
          const h = Math.sqrt(1 - u * u) * (0.9 + 0.15 * rnd());
          push(b.x + u * R * b.sx, b.y + up * h * R * b.sy, 0.25 + rnd() * 0.1, up * 0.3, 0.3 + rnd() * 0.2, 0.03 + rnd() * 0.015);
        }
        break;
    }
  }
}
