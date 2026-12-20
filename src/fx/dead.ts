import { BADGE_INTRO_MOVE, BADGE_INTRO_MS, BOARD_ANIMATION_MS } from '../components/boardConfig';
import { displayCell, SLICE_CLOSE_AT, sliceLine, sliceSegment, type PiecePush } from './slice';
import type { FxEffect } from './types';

/**
 * Already Dead (a brilliant rook move): the rook lands, the board goes dark around it, a beat, then a
 * blade cuts the board along the move's line and the halves part and close, as the iaido does. Its spoken
 * version (DEAD_SPOKEN) has a scene before the cut: お前はもう死んでいる ("you are already dead") is stamped
 * over the board character by character as a voice says it, two vertical columns read right to left, and
 * the opponent's king cries なにっ？！ ("what?!"). Timings (ms from the showing) and the brush's shape:
 * pure, shared by the overlay (AlreadyDead), the tiles (QuakeBoard's slice) and the sounds (synth.ts).
 */

/**
 * Which version plays: false, the cut alone, after a short pause; true, with the phrase, the cry and their
 * voices before it. Everything follows it: the timings, the sounds, the card's text and credit, the tests
 */
export const DEAD_SPOKEN = false as boolean;

/** The phrase's columns, right to left */
export const DEAD_COLUMNS = ['お前はもう', '死んでいる'] as const;

/** The first character comes as the badge's intro moves to its corner, so the two don't cover each other */
export const DEAD_TEXT_AT = BOARD_ANIMATION_MS + Math.round(BADGE_INTRO_MS * BADGE_INTRO_MOVE);
/**
 * The voice (src/assets/sound/dead-voice.wav, VOICEVOX:青山龍星) says the phrase; each character is
 * stamped as its mora starts (s into VOICEVOX's file: オ マ ワ モ オ シ ン デ イ ル, from its timings). The
 * file on the site is that one sped up DEAD_VOICE_TEMPO times, its pitch kept (ffmpeg atempo)
 */
export const DEAD_VOICE_MORAS = [0.118, 0.25, 0.516, 1.273, 1.48, 2.085, 2.357, 2.46, 2.606, 2.69];
export const DEAD_VOICE_TEMPO = 1.2;
/** A mora's time in the site's file (ms) */
const moraMs = (at: number) => Math.round((at * 1000) / DEAD_VOICE_TEMPO);
/** The voice starts so that its first mora falls on DEAD_TEXT_AT */
export const DEAD_VOICE_AT = DEAD_TEXT_AT - moraMs(DEAD_VOICE_MORAS[0]);
/** A character's stamp: big, then settled */
export const DEAD_STAMP_MS = 110;

/** When each character is stamped, in reading order (the right column first) */
export const DEAD_CHAR_TIMES: number[] = DEAD_VOICE_MORAS.map((at) => DEAD_VOICE_AT + moraMs(at));

/**
 * The opponent's cry, なにっ？！ (src/assets/sound/nani-voice.wav, VOICEVOX:雀松朱司), slammed in by its king
 * as the phrase goes, a beat after its last character; its speech starts NANI_SPEECH_MS into the file
 */
export const NANI_AT = DEAD_CHAR_TIMES[DEAD_CHAR_TIMES.length - 1] + DEAD_STAMP_MS + 230;
export const NANI_SPEECH_MS = 60;
export const NANI_VOICE_AT = NANI_AT - NANI_SPEECH_MS;
/** The cry's punch: big, then shaking, settling */
export const NANI_PUNCH_MS = 320;

/** The cry said (about 0.42 s, the stress on its second mora), a beat, then the stroke */
export const DEAD_HOLD_MS = 670;
/** Without the phrase: the pause between the badge leaving the rook and the cut, the board going dark meanwhile */
export const DEAD_PAUSE_MS = 450;
/** When the blade strikes, in either version */
export const deadStrikeAt = (spoken: boolean) => (spoken ? NANI_AT + DEAD_HOLD_MS : DEAD_TEXT_AT + DEAD_PAUSE_MS);
export const DEAD_STRIKE_AT = deadStrikeAt(DEAD_SPOKEN);
/** The brush crossing the board */
export const DEAD_STRIKE_MS = 170;
/** The halves part right after it, hold, and close (the slice's own shape, QuakeBoard's playSlice) */
export const DEAD_SPLIT_AT = DEAD_STRIKE_AT + DEAD_STRIKE_MS;
export const DEAD_SPLIT_MS = 1000;
/** The phrase gives way to the cry; the cry goes as the halves part */
export const DEAD_TEXT_OUT_AT = NANI_AT;
export const DEAD_TEXT_OUT_MS = 180;
export const NANI_OUT_AT = DEAD_SPLIT_AT;
export const NANI_OUT_MS = 260;

/** The board darkens before the first character, stays dark through the split, brightens as it closes */
export const DEAD_DIM_AT = DEAD_TEXT_AT - 120;
export const DEAD_DIM_IN_MS = 320;
export const DEAD_DIM = 0.3;
export const DEAD_MS = DEAD_SPLIT_AT + DEAD_SPLIT_MS;

/** The sounds of either version: the cut's, and before it the voices and a stamp per character */
export function deadSounds(spoken: boolean): NonNullable<FxEffect['sounds']> {
  const cut = { cue: 'brush' as const, atMs: deadStrikeAt(spoken) };
  if (!spoken) return [cut];
  return [
    { cue: 'deadVoice', atMs: DEAD_VOICE_AT },
    ...DEAD_CHAR_TIMES.map((atMs) => ({ cue: 'stamp' as const, atMs })),
    { cue: 'nani', atMs: NANI_VOICE_AT },
    cut,
  ];
}

/** Where a side's king stands in a position (FEN), or null */
export function kingSquareIn(fen: string | undefined, side: 'w' | 'b'): string | null {
  if (!fen) return null;
  const king = side === 'w' ? 'K' : 'k';
  const rows = fen.split(' ')[0].split('/');
  for (let r = 0; r < rows.length; r++) {
    let file = 0;
    for (const c of rows[r]) {
      if (c === king) return `${String.fromCharCode(97 + file)}${8 - r}`;
      file += /\d/.test(c) ? Number(c) : 1;
    }
  }
  return null;
}

/**
 * The squares Already Dead keeps whole, still and lit over its darkened, cut board: the moved pieces'
 * and, in the spoken version, the opponent's king's, as it cries out (else it darkens and parts like the rest)
 */
export function deadKeptSquares(
  moved: string[],
  after: string | undefined,
  color: 'w' | 'b',
  spoken = DEAD_SPOKEN
): { keep: string[]; king: string | null } {
  if (!spoken) return { keep: moved, king: null };
  const king = kingSquareIn(after, color === 'w' ? 'b' : 'w');
  return { keep: king && !moved.includes(king) ? [...moved, king] : moved, king };
}

/** A small seeded random generator (mulberry32): the same move always gets the same stroke */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A seed from a text (the move's squares) */
export function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The brush's thickness along the stroke, 0..1 at `x` (0..1): pressed hard at once, dragged thin and dry at the end */
export function brushProfile(x: number): number {
  if (x < 0 || x > 1) return 0;
  const press = Math.min(1, 0.45 + x / 0.06);
  const tail = x > 0.7 ? Math.max(0, 1 - ((x - 0.7) / 0.3) ** 1.4) : 1;
  return press * tail;
}

const f = (n: number) => n.toFixed(1);

/**
 * The stroke as an SVG picture, `length` × `height` px, the stroke along its middle, `thickness` px at its
 * widest: a red rim under ragged black ink, dry bristle streaks breaking up its tail, drops flung off it.
 * Drawn once (a still picture: it is only uncovered and faded, never animated inside).
 */
export function brushSvg(length: number, height: number, thickness: number, seed: number): string {
  const random = seeded(seed);
  const mid = height / 2;
  const steps = Math.max(24, Math.round(length / 7));
  // Ragged edges: slow waves plus a fine tremble, different above and below
  const wobble = () => {
    const [p1, p2] = [random() * 6.28, random() * 6.28];
    const fine = Array.from({ length: steps + 1 }, () => random());
    return (i: number) => 0.14 * Math.sin((i / steps) * 7 + p1) + 0.08 * Math.sin((i / steps) * 29 + p2) + 0.3 * (fine[i] - 0.5) ** 3 * 4 + 0.12 * (fine[i] - 0.5);
  };
  const shape = (half: number, top: (i: number) => number, bottom: (i: number) => number) => {
    const upper: string[] = [];
    const lower: string[] = [];
    for (let i = 0; i <= steps; i++) {
      const x = (i / steps) * length;
      const w = brushProfile(i / steps) * half;
      upper.push(`${f(x)},${f(mid - w * (1 + top(i)))}`);
      lower.unshift(`${f(x)},${f(mid + w * (1 + bottom(i)))}`);
    }
    return `M${upper.join('L')}L${lower.join('L')}Z`;
  };
  const top = wobble();
  const bottom = wobble();
  const half = thickness / 2;
  // The rim: the same stroke a little wider and shifted, so the red shows unevenly along both edges
  const rim = shape(half + Math.max(2, thickness * 0.09), (i) => top(i) * 1.2, (i) => bottom(i) * 1.2);
  const ink = shape(half, top, bottom);

  // Dry streaks: thin gaps in the ink, from mid-stroke into the tail, in the board's dark
  const streaks: string[] = [];
  for (let k = 0; k < 9; k++) {
    const y = mid + (random() - 0.5) * thickness * 0.8;
    const start = length * (0.4 + random() * 0.35);
    const end = length * (0.85 + random() * 0.15);
    streaks.push(`<path d="M${f(start)} ${f(y)}L${f(end)} ${f(y + (random() - 0.5) * 3)}" stroke="#2a0306" stroke-width="${f(0.8 + random() * 1.8)}" stroke-linecap="round"/>`);
  }
  // Drops flung along and off the stroke, mostly red, some ink
  const drops: string[] = [];
  for (let k = 0; k < 16; k++) {
    const x = length * (0.15 + random() * 0.85);
    const side = random() < 0.5 ? -1 : 1;
    const y = mid + side * (half * 1.1 + random() * thickness * 0.9);
    const r = 0.8 + random() * (thickness * 0.09);
    drops.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${random() < 0.7 ? '#e0182d' : '#050506'}"/>`);
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f(length)}" height="${f(height)}" viewBox="0 0 ${f(length)} ${f(height)}">` +
    // Turned end for end: the dry, thin end where the cut starts, the full, pressed one at the far end
    `<g transform="rotate(180 ${f(length / 2)} ${f(mid)})"><path d="${rim}" fill="#c8102e"/><path d="${ink}" fill="#060607"/>${streaks.join('')}${drops.join('')}</g></svg>`
  );
}

/** The tiles' part (QuakeBoard's slice): dark from before the phrase until the halves have closed */
export const DEAD_SLICE_TIMING = {
  dimAt: DEAD_DIM_AT,
  dimInMs: DEAD_DIM_IN_MS,
  brightenAt: DEAD_SPLIT_AT + SLICE_CLOSE_AT * DEAD_SPLIT_MS,
  dimEnd: DEAD_MS,
  dim: DEAD_DIM,
  splitAt: DEAD_SPLIT_AT,
  splitMs: DEAD_SPLIT_MS,
};

/** The color marking the cut's edges along the middle of the dry stroke */
export const CUT_COLOR = '#e0182d';

/**
 * The stroke as a dry brush leaves it (the reference: a loaded brush dragged once), `length` × `height`
 * px, the stroke along its middle, `thickness` px at its widest: from a dry, frayed start it swells to its
 * widest in the middle and narrows to a solid point at its end, so the two ends can't be confused. Made of
 * many bristles, each a thin wavering line with its own start, end and weight (the outer ones giving out
 * first), over a dense core: frayed edges, stray hairs past them, and from the middle on the dry gaps where
 * the brush ran out, more and longer toward the tail (cut out by a mask). Along its middle, where the
 * board is cut, a red line marks the cut's edges: inside the ink only, so each half of the board carries
 * its half of it as it parts. Turned end for end like brushSvg: the dry tail where the cut starts, the
 * pointed end at the far end. A still picture, never animated inside.
 */
export function drySvg(length: number, height: number, thickness: number, seed: number): string {
  const random = seeded(seed);
  const mid = height / 2;
  const half = thickness / 2;
  const scale = thickness / 40;
  // The stroke's half-width along it, t from its end, 0 (where the cut ends), to its dry tail, 1 (where it
  // starts): from a solid point it swells to its widest in the middle, then narrows into the tail
  const reach = (t: number) =>
    half * (t < 0.5 ? 0.1 + 0.9 * Math.sin((Math.PI / 2) * (t / 0.5)) ** 0.9 : 1 - 0.5 * ((t - 0.5) / 0.5) ** 1.4);
  // A path following the stroke at lateral place u (-1 to 1 of its half-width), from t0 to t1, wavering
  const follow = (u: number, t0: number, t1: number, waver: number) => {
    const points: string[] = [];
    const steps = 6;
    const phase = random() * Math.PI * 2;
    for (let i = 0; i <= steps; i++) {
      const t = t0 + ((t1 - t0) * i) / steps;
      const y = mid + u * reach(t) + Math.sin(phase + i * 1.3) * waver;
      points.push(`${f(t * length)} ${f(y)}`);
    }
    return `M${points[0]}L${points.slice(1).join(' ')}`;
  };
  const bristles: string[] = [];
  const count = Math.round(90 + thickness);
  for (let k = 0; k < count; k++) {
    // Denser toward the middle, a few out at the edge
    const spread = random() * 2 - 1;
    const u = Math.sign(spread) * Math.abs(spread) ** 0.8 * (0.92 + 0.12 * random());
    const edge = Math.min(1, Math.abs(u));
    // Each starts at the point, the outer ones a little later
    const t0 = 0.004 + edge * random() * 0.05;
    // The outer bristles give out first; the middle ones run on to the tail
    const t1 = Math.min(0.995, 1 - edge ** 1.2 * (0.2 + 0.55 * random()) - random() * 0.12);
    const width = Math.max(0.7, (1.2 + random() * 3.2) * scale * (1 - 0.4 * edge));
    bristles.push(`<path d="${follow(u, t0, t1, random() * thickness * 0.015)}" fill="none" stroke-width="${f(width)}"/>`);
  }
  // The dense core: solid from the point through the middle, giving way to the bristles in the tail
  const steps = 48;
  const top: string[] = [];
  const bottom: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = 0.003 + (i / steps) * 0.65;
    const w = reach(t) * (t < 0.5 ? 0.9 : 0.9 - 2.4 * (t - 0.5)) * (1 + (random() - 0.5) * 0.08);
    top.push(`${f(t * length)},${f(mid - w)}`);
    bottom.unshift(`${f(t * length)},${f(mid + w)}`);
  }
  const core = `<path d="M${top.join('L')}L${bottom.join('L')}Z" stroke="none"/>`;
  // Dry gaps: streaks the brush left bare, from the middle on, more and longer toward the tail
  const gaps: string[] = [];
  for (let k = 0; k < 30; k++) {
    const u = (random() * 2 - 1) * 0.9;
    const t0 = 0.32 + random() ** 0.7 * 0.5;
    const t1 = Math.min(1, t0 + 0.08 + random() * (0.25 + t0 * 0.5));
    const width = Math.max(0.5, (0.5 + random() * (1 + t0 * 2.5)) * scale);
    gaps.push(`<path d="${follow(u, t0, t1, random() * thickness * 0.01)}" fill="none" stroke-width="${f(width)}"/>`);
  }
  // Stray hairs along the edges toward the tail, and a few drops flung off the body
  const hairs: string[] = [];
  for (let k = 0; k < 5; k++) {
    const side = random() < 0.5 ? -1 : 1;
    const t0 = 0.3 + random() * 0.35;
    hairs.push(`<path d="${follow(side * (1.04 + random() * 0.12), t0, Math.min(0.97, t0 + 0.1 + random() * 0.25), 0.8)}" fill="none" stroke-width="${f(Math.max(0.4, 0.6 * scale))}" opacity="0.75"/>`);
  }
  const drops: string[] = [];
  for (let k = 0; k < 5; k++) {
    const t = 0.15 + random() * 0.4;
    const side = random() < 0.5 ? -1 : 1;
    const y = mid + side * reach(t) * (1.15 + random() * 0.5);
    drops.push(`<circle cx="${f(t * length)}" cy="${f(y)}" r="${f(0.6 + random() * 1.8 * scale)}" stroke="none"/>`);
  }
  // The cut along the middle: a red band with a bright core, both edges of the cut in color
  const cut = Math.max(2.5, thickness * 0.07);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f(length)}" height="${f(height)}" viewBox="0 0 ${f(length)} ${f(height)}">` +
    `<defs><g id="b" fill="currentColor" stroke="currentColor" stroke-linecap="round">${core}${bristles.join('')}</g>` +
    `<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="${f(length)}" height="${f(height)}">` +
    `<use href="#b" color="#fff"/><g stroke="#000" stroke-linecap="round">${gaps.join('')}</g></mask></defs>` +
    `<g transform="rotate(180 ${f(length / 2)} ${f(mid)})">` +
    `<g mask="url(#m)"><use href="#b" color="#060607"/>` +
    `<path d="M0 ${f(mid)}L${f(length)} ${f(mid)}" stroke="${CUT_COLOR}" stroke-width="${f(cut)}"/>` +
    `<path d="M0 ${f(mid)}L${f(length)} ${f(mid)}" stroke="#ff7a86" stroke-width="${f(cut * 0.3)}"/></g>` +
    `<g fill="#060607" stroke="#060607" stroke-linecap="round" fill-opacity="0.9">${hairs.join('')}${drops.join('')}</g>` +
    `</g></svg>`
  );
}

/**
 * The cut as an SVG picture, `length` × `height` px, along its middle, `thickness` px at its widest: a lens
 * tapering to both ends, a slightly ragged black edge (ink) around a red band with a bright core, in a soft
 * red glow. Drawn into both halves of the board, each showing its side: the two edges of the wound.
 */
export function cutSvg(length: number, height: number, thickness: number, seed: number): string {
  const random = seeded(seed);
  const mid = height / 2;
  const steps = 64;
  // The lens: thin at both ends, widest a little before the middle (the blade bites, then runs out)
  const profile = (x: number) => Math.sin(Math.PI * Math.min(1, x ** 0.85)) ** 0.7;
  const noise = Array.from({ length: steps + 1 }, () => random());
  const lens = (width: number, ragged: number) => {
    const top: string[] = [];
    const bottom: string[] = [];
    for (let i = 0; i <= steps; i++) {
      const x = i / steps;
      const w = (width / 2) * profile(x) * (1 + (noise[i] - 0.5) * ragged);
      top.push(`${f(x * length)},${f(mid - w)}`);
      bottom.unshift(`${f(x * length)},${f(mid + w * (1 + (noise[steps - i] - 0.5) * ragged))}`);
    }
    return `M${top.join('L')}L${bottom.join('L')}Z`;
  };
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f(length)}" height="${f(height)}" viewBox="0 0 ${f(length)} ${f(height)}">` +
    `<path d="${lens(thickness * 2.6, 0)}" fill="${CUT_COLOR}" opacity="0.16"/>` +
    `<path d="${lens(thickness * 1.6, 0)}" fill="${CUT_COLOR}" opacity="0.22"/>` +
    `<path d="${lens(thickness, 0.5)}" fill="#060607"/>` +
    `<path d="${lens(thickness * 0.55, 0.15)}" fill="${CUT_COLOR}"/>` +
    `<path d="${lens(thickness * 0.16, 0)}" fill="#ffd9de"/>` +
    `</svg>`
  );
}

/** One drop thrown off the cut: where (t along the cut, 0..1), to which side, how, in squares and ms */
export interface CutDrop {
  t: number;
  side: 1 | -1;
  /** Turned from the cut's normal toward the blade's way, in radians */
  angle: number;
  distance: number;
  length: number;
  width: number;
  color: string;
  ms: number;
}

/**
 * The drops the cut throws off as the blade passes: red and black, most short, a few long streaks, more
 * where the blade is in the board (t from 0.1 to 0.9 of the cut). Seeded by the move.
 */
export function cutSpray(seed: number, count = 36): CutDrop[] {
  const random = seeded(seed);
  return Array.from({ length: count }, (_, i) => {
    const streak = i % 6 === 0;
    return {
      t: 0.1 + random() * 0.8,
      side: random() < 0.5 ? -1 : 1,
      angle: (random() * 1.1 - 0.25) * (streak ? 0.6 : 1),
      distance: streak ? 0.9 + random() * 0.9 : 0.3 + random() ** 1.5 * 1.1,
      length: streak ? 0.35 + random() * 0.35 : 0.06 + random() * 0.14,
      width: streak ? 0.025 + random() * 0.02 : 0.04 + random() * 0.06,
      color: random() < 0.35 ? '#060607' : random() < 0.5 ? CUT_COLOR : '#ff3b52',
      ms: 380 + random() * 340,
    };
  });
}

/**
 * One side of the cut's pressure wave as an SVG picture, `length` × `height` px, the cut along its top: a
 * front bowed away from the cut, thin at both ends, bright so it reads over the red flash, a black line
 * behind it and a red wake fading back toward the cut. The other side is the same picture mirrored.
 */
export function waveSvg(length: number, height: number): string {
  // A bow from end to end, `depth` px deep in the middle (a quadratic curve reaches half its control point)
  const bow = (depth: number, back = false) =>
    back ? `Q${f(length / 2)} ${f(depth * 2)} 0 0Z` : `M0 0Q${f(length / 2)} ${f(depth * 2)} ${f(length)} 0`;
  const crescent = (front: number, back: number) => bow(height * front) + bow(height * back, true);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f(length)}" height="${f(height)}" viewBox="0 0 ${f(length)} ${f(height)}">` +
    `<defs><linearGradient id="w" x1="0" y1="0" x2="0" y2="1"><stop offset="0.2" stop-color="${CUT_COLOR}" stop-opacity="0"/><stop offset="1" stop-color="${CUT_COLOR}" stop-opacity="0.75"/></linearGradient></defs>` +
    `<path d="${crescent(0.9, 0)}" fill="url(#w)"/>` +
    `<path d="${crescent(0.9, 0.78)}" fill="#060607" opacity="0.8"/>` +
    `<path d="${crescent(1, 0.88)}" fill="#ff3b52"/>` +
    `<path d="${crescent(1, 0.95)}" fill="#ffd9de"/>` +
    `</svg>`
  );
}

/** How far the cut starts and ends past the board's edges, in squares */
export const DEAD_OVERSHOOT = 0.15;

/** The pressure wave, as the halves part: how deep a front bows, in squares, and how long it runs */
export const WAVE_AT = DEAD_SPLIT_AT - 40;
export const WAVE_DEPTH = 0.9;
export const WAVE_MS = 560;
/** Its fronts: each one's start (ms after the first), strength and way (squares) */
export const WAVES = [
  { delay: 0, opacity: 1, reach: 2.4 },
  { delay: 120, opacity: 0.6, reach: 1.6 },
];
/** A front's run, linear between these: the share of its way and of its bow's depth */
export const WAVE_STEPS = [
  { offset: 0, way: 0, depth: 0.15, opacity: 0 },
  { offset: 0.08, way: 0.2, depth: 0.4, opacity: 1 },
  { offset: 0.5, way: 0.75, depth: 0.9, opacity: 0.85 },
  { offset: 1, way: 1, depth: 1, opacity: 0 },
];

/**
 * When the first front reaches a place `distance` squares off the cut, `along` (0..1) of it (ms from the
 * wave's start), or null when it never does. The front bows: the cut's middle is reached sooner than its ends
 */
export function deadWaveReachMs(distance: number, along: number): number | null {
  const bow = 4 * along * (1 - along) * WAVE_DEPTH;
  const front = WAVE_STEPS.map(({ way, depth }) => way * WAVES[0].reach + depth * bow);
  if (distance <= front[0]) return 0;
  for (let i = 1; i < front.length; i++) {
    if (distance > front[i]) continue;
    const from = WAVE_STEPS[i - 1].offset;
    const share = (distance - front[i - 1]) / (front[i] - front[i - 1]);
    return Math.round((from + share * (WAVE_STEPS[i].offset - from)) * WAVE_MS);
  }
  return null;
}

/**
 * A piece's push by the wave: straight away from the cut as the front reaches it, weaker with distance
 * (`atMs` from the showing); null on the cut itself and beyond the wave
 */
export function deadWavePush(from: string, to: string, square: string, flipped: boolean): PiecePush | null {
  const line = sliceLine(from, to, flipped);
  const [a, b] = sliceSegment(line, DEAD_OVERSHOOT);
  const { col, row } = displayCell(square, flipped);
  const off = (col + 0.5 - line.origin.x) * line.normal.x + (row + 0.5 - line.origin.y) * line.normal.y;
  const distance = Math.abs(off);
  if (distance < 0.5) return null;
  const along = ((col + 0.5 - a.x) * line.along.x + (row + 0.5 - a.y) * line.along.y) / Math.hypot(b.x - a.x, b.y - a.y);
  const reached = deadWaveReachMs(distance, along);
  if (reached === null) return null;
  const side = Math.sign(off);
  return { atMs: WAVE_AT + reached, x: line.normal.x * side, y: line.normal.y * side, strength: 1.5 * (1 - distance / 5) };
}
