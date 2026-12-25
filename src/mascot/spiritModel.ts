/**
 * The ink spirit, the review's mascot, as a model: no frames, only numbers. An emotion is a set of
 * target values (how open and slanted the eyes are, how the body is squashed, how bright the fire,
 * how wild the fur…); every value is pulled to its target by a spring, so any emotion turns into any
 * other smoothly, also halfway through a change. On top of the emotion: he looks at the pointer (or
 * glances around by himself), blinks at random, is irritated by a pointer that comes too close (he
 * glares at it), and gets angry when poked, furious at three pokes in a row (he is spiteful). The
 * emotions are six families, each at three strengths, plus a neutral rest. The eyes' trails are particles
 * that leave the eyes' outer corners and drift, so they lag behind when he moves.
 * Entering a strong emotion plays its burst (spiritFx.ts): an extra motion and elements of its own.
 * Pure (no DOM): spiritRender.ts draws it, SpiritPlayer runs it.
 * Units: the canvas spans [-1, 1] on both axes, y up.
 */

import { BURST_S, SpiritFx, burstMotion, isBurstKind } from './spiritFx';

/** Six families at three strengths (weak, medium, strong), and a neutral rest */
export type Emotion =
  | 'idle'
  // joy: a slightly cheerful boredom, joy, elation
  | 'mockery'
  | 'joy'
  | 'elation'
  // sadness: a slightly sad boredom, sadness, despair
  | 'indifference'
  | 'sadness'
  | 'despair'
  // fear: wariness, fear, terror
  | 'wary'
  | 'fear'
  | 'terror'
  // anger: irritation, anger, rage
  | 'irritation'
  | 'anger'
  | 'rage'
  // surprise: interest, surprise, shock
  | 'interest'
  | 'surprise'
  | 'shock'
  // disgust: displeasure (a bored one), disgust, revulsion
  | 'displeasure'
  | 'disgust'
  | 'revulsion';

export const EMOTION_FAMILIES = {
  joy: ['mockery', 'joy', 'elation'],
  sadness: ['indifference', 'sadness', 'despair'],
  fear: ['wary', 'fear', 'terror'],
  anger: ['irritation', 'anger', 'rage'],
  surprise: ['interest', 'surprise', 'shock'],
  disgust: ['displeasure', 'disgust', 'revulsion'],
} as const satisfies Record<string, readonly [Emotion, Emotion, Emotion]>;

/** A strong emotion fades to its family's middle one after this long, s: as soon as its burst is over */
export const STRONG_FADE_S = BURST_S;
/** Strong emotions that last as long as they are asked for: despair lies spread over the floor */
const LASTING: ReadonlySet<Emotion> = new Set<Emotion>(['despair']);

/** The middle emotion of a strong one's family; any other emotion as it is */
export function calmed(emotion: Emotion): Emotion {
  for (const [, middle, strong] of Object.values(EMOTION_FAMILIES)) if (strong === emotion) return middle;
  return emotion;
}

export interface Pose {
  /** Eye opening, 0 closed .. 1 wide */
  open: number;
  /** Eye tilt: positive = inner corners down (angry, sly), negative = outer corners down (sad) */
  slant: number;
  /** Bend of the slit: positive = ^ (laughing), negative = sagging */
  curve: number;
  /** Eye length */
  size: number;
  sx: number;
  sy: number;
  y: number;
  tilt: number;
  fire: number;
  /** Trembling amplitude */
  shake: number;
  /** How far the fur sticks out */
  fur: number;
  bob: number;
  bobHz: number;
  /** Where the emotion itself looks */
  lookX: number;
  lookY: number;
  /** How much the pointer (or his glances) wins over the emotion's own look */
  gaze: number;
}

type Param = keyof Pose;

export const EMOTIONS: Record<Emotion, Pose> = {
  idle: { open: 0.55, slant: 0.22, curve: 0, size: 1, sx: 1, sy: 1, y: 0, tilt: 0, fire: 1, shake: 0, fur: 1, bob: 0.025, bobHz: 0.5, lookX: 0, lookY: 0, gaze: 1 },
  mockery: { open: 0.42, slant: 0.3, curve: 0.35, size: 1, sx: 1, sy: 1, y: 0, tilt: 0.1, fire: 1.1, shake: 0, fur: 1, bob: 0.025, bobHz: 0.6, lookX: 0.2, lookY: 0, gaze: 0.6 },
  joy: { open: 0.32, slant: 0.1, curve: 0.7, size: 1.05, sx: 1.02, sy: 1.03, y: 0.02, tilt: 0, fire: 1.35, shake: 0, fur: 1.1, bob: 0.04, bobHz: 1.6, lookX: 0, lookY: 0.05, gaze: 0.4 },
  elation: { open: 0.2, slant: 0.1, curve: 1, size: 1.12, sx: 1.08, sy: 1.1, y: 0.05, tilt: 0, fire: 1.9, shake: 0, fur: 1.5, bob: 0.06, bobHz: 3.2, lookX: 0, lookY: 0.15, gaze: 0.2 },
  indifference: { open: 0.34, slant: 0, curve: 0, size: 0.98, sx: 1.01, sy: 0.99, y: -0.01, tilt: 0, fire: 0.8, shake: 0, fur: 0.95, bob: 0.015, bobHz: 0.3, lookX: 0.4, lookY: 0, gaze: 0.3 },
  sadness: { open: 0.28, slant: -0.38, curve: -0.2, size: 0.95, sx: 1.05, sy: 0.92, y: -0.05, tilt: -0.08, fire: 0.6, shake: 0, fur: 0.8, bob: 0.012, bobHz: 0.3, lookX: -0.45, lookY: -0.5, gaze: 0.15 },
  despair: { open: 0.18, slant: -0.45, curve: -0.3, size: 0.9, sx: 1.28, sy: 0.68, y: -0.16, tilt: 0, fire: 0.3, shake: 0, fur: 0.6, bob: 0.005, bobHz: 0.2, lookX: 0, lookY: -0.6, gaze: 0.1 },
  wary: { open: 0.7, slant: -0.08, curve: 0, size: 0.9, sx: 0.96, sy: 0.96, y: -0.02, tilt: 0, fire: 0.9, shake: 0.001, fur: 1.2, bob: 0.012, bobHz: 0.8, lookX: 0, lookY: 0, gaze: 1 },
  fear: { open: 1, slant: -0.25, curve: 0, size: 0.75, sx: 0.86, sy: 0.84, y: -0.06, tilt: 0, fire: 0.75, shake: 0.004, fur: 1.6, bob: 0.01, bobHz: 1, lookX: 0, lookY: 0, gaze: 1 },
  terror: { open: 1.15, slant: -0.35, curve: 0, size: 0.6, sx: 0.78, sy: 0.76, y: -0.1, tilt: 0, fire: 0.55, shake: 0.009, fur: 2, bob: 0, bobHz: 1, lookX: 0, lookY: 0, gaze: 1 },
  irritation: { open: 0.3, slant: 0.5, curve: -0.15, size: 1, sx: 1.04, sy: 0.97, y: 0, tilt: 0, fire: 1.35, shake: 0.0015, fur: 1.25, bob: 0.01, bobHz: 1.2, lookX: 0, lookY: 0, gaze: 1 },
  anger: { open: 0.38, slant: 0.62, curve: -0.1, size: 1.05, sx: 1.05, sy: 1.03, y: 0, tilt: 0, fire: 1.7, shake: 0.003, fur: 1.5, bob: 0.01, bobHz: 1.5, lookX: 0, lookY: 0, gaze: 1 },
  rage: { open: 0.3, slant: 0.8, curve: -0.2, size: 1.1, sx: 1.12, sy: 1.08, y: 0.02, tilt: 0, fire: 2.2, shake: 0.006, fur: 2, bob: 0.01, bobHz: 2, lookX: 0, lookY: 0, gaze: 1 },
  interest: { open: 0.7, slant: 0.05, curve: 0.1, size: 1.05, sx: 1, sy: 1.02, y: 0.01, tilt: 0.1, fire: 1.15, shake: 0, fur: 1.05, bob: 0.02, bobHz: 0.6, lookX: 0, lookY: 0, gaze: 1 },
  surprise: { open: 1.05, slant: 0, curve: 0.05, size: 1.12, sx: 0.98, sy: 1.05, y: 0.03, tilt: 0, fire: 1.4, shake: 0, fur: 1.4, bob: 0.01, bobHz: 1, lookX: 0, lookY: 0, gaze: 0.4 },
  shock: { open: 1.25, slant: 0, curve: 0, size: 1.25, sx: 0.95, sy: 1.1, y: 0.04, tilt: 0, fire: 1.6, shake: 0.004, fur: 1.9, bob: 0, bobHz: 1, lookX: 0, lookY: 0, gaze: 0.2 },
  displeasure: { open: 0.35, slant: 0.05, curve: -0.25, size: 0.95, sx: 1.02, sy: 0.98, y: -0.01, tilt: -0.05, fire: 0.85, shake: 0, fur: 0.95, bob: 0.012, bobHz: 0.3, lookX: 0.5, lookY: 0.3, gaze: 0.2 },
  disgust: { open: 0.25, slant: 0.25, curve: -0.5, size: 0.95, sx: 1.06, sy: 0.94, y: -0.02, tilt: -0.12, fire: 1, shake: 0, fur: 1.2, bob: 0.008, bobHz: 0.4, lookX: -0.6, lookY: 0.1, gaze: 0.2 },
  revulsion: { open: 0.15, slant: 0.35, curve: -0.8, size: 0.9, sx: 1.1, sy: 0.88, y: -0.04, tilt: -0.2, fire: 1.1, shake: 0.003, fur: 1.5, bob: 0.004, bobHz: 0.5, lookX: -0.8, lookY: 0.2, gaze: 0.05 },
};

/** A jolt on entering an emotion: added to the springs' velocities */
const KICKS: Partial<Record<Emotion, Partial<Record<Param, number>>>> = {
  joy: { sy: 1.5 },
  elation: { sy: 3 },
  fear: { sx: -3, sy: -3 },
  terror: { sx: -5, sy: -5, fur: 8 },
  anger: { sx: -5, sy: -5, fur: 10 },
  rage: { sx: -6, sy: -6, fur: 14 },
  surprise: { sy: 2.5, fur: 4 },
  shock: { sy: 4, y: 1.2, fur: 8 },
  revulsion: { sx: 2, sy: -3 },
};

const PARAMS = Object.keys(EMOTIONS.idle) as Param[];
const STIFFNESS: Partial<Record<Param, [number, number]>> = { open: [260, 22], fire: [120, 14], shake: [200, 26] };

export interface Spring {
  x: number;
  v: number;
  /** Stiffness */
  k: number;
  /** Damping */
  c: number;
}

function spring(x: number, k = 140, c = 15): Spring {
  return { x, v: 0, k, c };
}

/** One step of a damped spring towards target (two semi-implicit Euler substeps: stable up to dt 1/30) */
export function stepSpring(s: Spring, target: number, dt: number) {
  for (let i = 0; i < 2; i++) {
    const h = dt / 2;
    s.v += (s.k * (target - s.x) - s.c * s.v) * h;
    s.x += s.v * h;
  }
}

export const BODY_RADIUS = 0.56;
const BASE_Y = -0.04;
/** A trail particle's life, s */
export const TRAIL_LIFE = 0.85;
export const POKE_ANGRY_S = 2.2;
/** Pokes this close together, this many: rage instead of anger, for longer */
const RAGE_POKES = 3;
const RAGE_WINDOW_S = 4;
export const POKE_RAGE_S = 3;
const POINTER_RECENT_S = 2.5;

/** The slit's half-height along it, s from the inner corner (0) to the outer (1), where the trail goes on */
export function eyeProfile(s: number): number {
  return Math.pow(Math.max(0, Math.sin(Math.PI * (0.02 + 0.9 * s))), 0.75);
}

export type Point = [number, number];

export interface Eye {
  side: -1 | 1;
  center: Point;
  /** Half-height of the slit */
  h: number;
  /** A point of the slit: s along it from the inner corner, w across it */
  pt(s: number, w: number): Point;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  /** The slit's half-height when it left the eye */
  w: number;
}

/** What a poke did: angered him, made him furious, or (in despair, a single one) only made his puddle
 *  wobble */
export type PokeKind = 'anger' | 'rage' | 'puddle';

export interface Body {
  x: number;
  y: number;
  sx: number;
  sy: number;
  tilt: number;
}

export class SpiritState {
  /** The emotion shown: the one asked for (a strong one faded to its middle one after a while), unless
   *  he is angry (or furious) at a poke */
  emotion: Emotion = 'idle';
  time = 0;
  readonly params = Object.fromEntries(
    PARAMS.map((p) => [p, spring(EMOTIONS.idle[p], ...(STIFFNESS[p] ?? []))]),
  ) as Record<Param, Spring>;
  readonly look = { x: spring(0, 160, 18), y: spring(0, 160, 18) };
  /** 0..1: how much a close pointer irritates him, over the emotion */
  readonly annoyance = spring(0, 300, 30);
  readonly blinkSpring = spring(1, 1400, 75);
  readonly trails: [Particle[], Particle[]] = [[], []];
  /** The strong emotions' bursts */
  readonly fx = new SpiritFx();
  body: Body = { x: 0, y: BASE_Y, sx: 1, sy: 1, tilt: 0 };
  eyes: [Eye, Eye];

  private asked: Emotion = 'idle';
  private askedAt = 0;
  private pokedUntil = -1;
  private pokes: number[] = [];
  private pointer: { x: number; y: number; at: number } | null = null;
  private bothered = false;
  private glance = { x: 0, y: 0, next: 1 };
  private blink = { next: 2, until: -1 };
  private phase = 0;
  private emitAcc = 0;
  /** The burst's last vertical shift: the trails ride along with it */
  private extraDy = 0;
  /** 0..1: how far despair has spread him over the floor (his lower half flattened and widened in the
   *  shader, `spread`), slowly, and back as he gathers himself up for another emotion */
  private readonly spreadSpring = spring(0, 30, 11);

  constructor(private random: () => number = Math.random) {
    this.eyes = this.placeEyes();
  }

  /** The emotion to show; `again`: a new reaction (another move), so a strong one asked again plays
   *  its jolt and burst once more, even when it hasn't faded yet */
  setEmotion(emotion: Emotion, again = false) {
    if (emotion === this.asked && !(again && isBurstKind(emotion))) return;
    this.asked = emotion;
    this.askedAt = this.time;
    if (this.time >= this.pokedUntil) this.enter(emotion);
  }

  /** The asked emotion as it is now: a strong one fades to its middle one after STRONG_FADE_S, but despair */
  private wanted(): Emotion {
    if (LASTING.has(this.asked)) return this.asked;
    return this.time - this.askedAt >= STRONG_FADE_S ? calmed(this.asked) : this.asked;
  }

  /** A poke: angry for a while (furious after a few in a row), then back to the asked emotion. A poke
   *  while he is still angry or furious at one only makes it last longer (furious stays furious). In
   *  despair a single poke doesn't anger him, his puddle only wobbles; a few in a row still do */
  poke(): PokeKind {
    const active = this.time < this.pokedUntil;
    this.pokes = [...this.pokes.filter((t) => this.time - t < RAGE_WINDOW_S), this.time];
    const rage = this.pokes.length >= RAGE_POKES || (active && this.emotion === 'rage');
    if (!rage && !active && this.emotion === 'despair') {
      this.params.sy.v -= 1.5;
      this.params.sx.v += 1;
      return 'puddle';
    }
    this.pokedUntil = this.time + (rage ? POKE_RAGE_S : POKE_ANGRY_S);
    this.enter(rage ? 'rage' : 'anger');
    return rage ? 'rage' : 'anger';
  }

  /** The pointer moved to x, y (canvas units) */
  pointAt(x: number, y: number) {
    this.pointer = { x, y, at: this.time };
  }

  /** Whether x, y (canvas units) is on him */
  hits(x: number, y: number): boolean {
    return Math.hypot(x - this.body.x, y - this.body.y) < BODY_RADIUS * 1.1;
  }

  private enter(emotion: Emotion, jolt = true) {
    this.emotion = emotion;
    const kick = jolt && KICKS[emotion];
    if (kick) for (const p of Object.keys(kick) as Param[]) this.params[p].v += kick[p]!;
    if (jolt && isBurstKind(emotion)) this.fx.start(emotion);
    // a new emotion ends the burst; fading calmly to the middle one lets it settle
    else if (jolt && this.fx.kind !== emotion) this.fx.stop();
  }

  /** Advance by dt seconds; with reduced motion he holds the emotion's pose, without moving */
  update(dt: number, reduced: boolean) {
    this.time += dt;
    const poked = this.time < this.pokedUntil;
    const wanted = this.wanted();
    // fading is calm: no jolt (going back from a poke's anger has one)
    if (!poked && this.emotion !== wanted) this.enter(wanted, wanted === this.asked);
    const target = EMOTIONS[this.emotion];
    const annoyed = EMOTIONS.irritation;
    const { body } = this;

    // a pointer close to him irritates him, over any emotion but the anger at a poke
    const p = this.pointer;
    const recent = p !== null && this.time - p.at < POINTER_RECENT_S;
    const dist = p ? Math.hypot(p.x - body.x, p.y - body.y) : Infinity;
    if (recent && dist < BODY_RADIUS * 1.25) this.bothered = true;
    else if (!recent || dist > BODY_RADIUS * 1.7) this.bothered = false;
    // (not in despair: lying as a puddle, he doesn't care)
    stepSpring(this.annoyance, this.bothered && !poked && this.emotion !== 'despair' ? 1 : 0, dt);
    const f = Math.min(1, Math.max(0, this.annoyance.x));
    for (const k of PARAMS) stepSpring(this.params[k], target[k] + (annoyed[k] - target[k]) * f, dt);

    // gaze: the pointer, or his own glances while nobody moves it
    let gx: number;
    let gy: number;
    if (recent && p) {
      const vx = p.x - body.x;
      const vy = p.y - body.y;
      const m = Math.hypot(vx, vy) || 1;
      const s = Math.min(1, m / 0.8);
      gx = (vx / m) * s;
      gy = (vy / m) * s;
    } else {
      if (this.time > this.glance.next) {
        this.glance.x = this.random() < 0.35 ? 0 : this.random() * 1.6 - 0.8;
        this.glance.y = this.random() * 0.6 - 0.3;
        this.glance.next = this.time + 1.2 + this.random() * 3;
      }
      gx = this.glance.x;
      gy = this.glance.y;
    }
    const P = this.params;
    const w = P.gaze.x;
    stepSpring(this.look.x, P.lookX.x * (1 - w) + gx * w, dt);
    stepSpring(this.look.y, P.lookY.x * (1 - w) + gy * w, dt);

    if (this.time > this.blink.next) {
      this.blink.until = this.time + 0.09;
      this.blink.next = this.time + 2 + this.random() * 4.5;
    }
    stepSpring(this.blinkSpring, this.time < this.blink.until ? 0.05 : 1, dt);

    if (reduced) {
      for (const k of PARAMS) {
        P[k].x = target[k];
        P[k].v = 0;
      }
      this.blinkSpring.x = 1;
    }
    this.phase += 2 * Math.PI * P.bobHz.x * dt;
    const lx = this.look.x.x;
    if (reduced) this.fx.clear();
    const m = burstMotion(this.fx.kind, this.fx.t, lx);
    const spreadTo = this.emotion === 'despair' ? 1 : 0;
    stepSpring(this.spreadSpring, spreadTo, dt);
    if (reduced) {
      this.spreadSpring.x = spreadTo;
      this.spreadSpring.v = 0;
    }
    const sp = this.spread;
    // spread: he sinks a little, narrower on top, as the shader spreads his lower half
    m.sy *= 1 - 0.15 * sp;
    m.sx *= 1 - 0.12 * sp;
    m.dy -= 0.17 * sp;
    m.still = Math.max(m.still, sp);
    const calm = 1 - m.still;
    const breath = reduced ? 0 : Math.sin(this.time * Math.PI) * calm;
    const bob = reduced ? 0 : P.bob.x * Math.sin(this.phase) * calm;
    const shake = reduced ? 0 : P.shake.x + m.shake;
    const t = this.time;
    this.body = {
      x: shake * (Math.sin(t * 53) + Math.sin(t * 71.3)) * 0.5 + 0.03 * lx + m.dx,
      y: BASE_Y + P.y.x + bob + shake * (Math.sin(t * 61.7) + Math.sin(t * 47.1)) * 0.5 + m.dy,
      sx: P.sx.x * (1 - 0.015 * breath) * m.sx,
      sy: P.sy.x * (1 + 0.025 * breath) * m.sy,
      tilt: P.tilt.x - 0.04 * lx,
    };
    this.eyes = this.placeEyes();

    if (reduced) {
      this.trails[0].length = 0;
      this.trails[1].length = 0;
      return;
    }
    // lying down and bursts moving him carry the trails with him, or they'd hang behind as threads
    const shift = m.dy - this.extraDy;
    this.extraDy = m.dy;
    if (shift) for (const trail of this.trails) for (const q of trail) q.y += shift;
    this.fx.step(dt, this.body, lx, this.random);
    this.moveTrails(dt);
  }

  /** 0..1: how far despair has spread him over the floor */
  get spread(): number {
    return Math.min(1, Math.max(0, this.spreadSpring.x));
  }

  private placeEyes(): [Eye, Eye] {
    const P = this.params;
    const { body } = this;
    const size = P.size.x;
    const len = 0.24 * size;
    const h = Math.max(0.004, 0.055 * size * P.open.x * this.blinkSpring.x);
    const c = Math.cos(body.tilt);
    const s = Math.sin(body.tilt);
    const toWorld = (x: number, y: number): Point => {
      x *= body.sx;
      y *= body.sy;
      return [body.x + x * c - y * s, body.y + x * s + y * c];
    };
    const eye = (side: -1 | 1): Eye => {
      const ecx = side * 0.2 + this.look.x.x * 0.075;
      const ecy = 0.06 + this.look.y.x * 0.055;
      const rot = side * P.slant.x;
      const rc = Math.cos(rot);
      const rs = Math.sin(rot);
      const curve = P.curve.x;
      return {
        side,
        h,
        center: toWorld(ecx, ecy),
        pt: (u, v) => {
          const x = side * (u - 0.5) * len;
          const y = v + curve * 0.045 * size * Math.sin(Math.PI * u);
          return toWorld(ecx + x * rc - y * rs, ecy + x * rs + y * rc);
        },
      };
    };
    return [eye(-1), eye(1)];
  }

  private moveTrails(dt: number) {
    const F1 = eyeProfile(1);
    this.emitAcc += dt;
    while (this.emitAcc > 1 / 60) {
      this.emitAcc -= 1 / 60;
      this.eyes.forEach((e, i) => {
        const [ox, oy] = e.pt(1, 0.15 * e.h * F1);
        const [ix, iy] = e.pt(0.6, 0);
        const dx = ox - ix;
        const dy = oy - iy;
        const m = Math.hypot(dx, dy) || 1;
        this.trails[i].unshift({ x: ox, y: oy, vx: (dx / m) * 0.75, vy: (dy / m) * 0.75 + 0.12, age: 0, w: e.h });
      });
    }
    const t = this.time;
    const damp = Math.exp(-2.2 * dt);
    for (const trail of this.trails) {
      for (const q of trail) {
        q.age += dt;
        // one field for all: neighbours move together, so the trail bends without jagging
        q.vx += Math.sin(q.y * 7 + t * 2.6) * 0.45 * dt;
        q.vy += (Math.cos(q.x * 6 + t * 2.1) * 0.35 + 0.15) * dt;
        q.vx *= damp;
        q.vy *= damp;
        q.x += q.vx * dt;
        q.y += q.vy * dt;
      }
      while (trail.length && trail[trail.length - 1].age > TRAIL_LIFE) trail.pop();
    }
  }
}
