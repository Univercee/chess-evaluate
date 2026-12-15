import { BOARD_ANIMATION_MS, IMPACT_HOP_MS, IMPACT_LEAD_MS, IMPACT_PUSH_MS, IMPACT_WAVE_AT } from '../components/boardConfig';
import { displayCell } from './slice';

/**
 * The impact's pieces (pure, tested): when the shockwave reaches each piece and pushes it away from the
 * knight, and when each hops as the knight lands. The ring is KnightImpact's: a disc as wide as the
 * board, its bright band at WAVE_BAND of its radius, scaled from WAVE_FROM to WAVE_TO by WAVE_EASING
 * over WAVE_MS (keyframes ik-wave). Keep them in step.
 */
export const WAVE_MS = 480;
export const WAVE_EASING = [0.15, 0.6, 0.3, 1] as const;
const WAVE_FROM = 0.08;
const WAVE_TO = 3.9;
/** The ring's bright band, as a share of the disc's radius */
const WAVE_BAND = 0.64;

/** A CSS cubic-bezier easing: the output for an input in 0..1 */
function bezier([x1, y1, x2, y2]: readonly [number, number, number, number]) {
  const at = (t: number, a: number, b: number) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t ** 2 * b + t ** 3;
  return { x: (t: number) => at(t, x1, x2), y: (t: number) => at(t, y1, y2) };
}

/**
 * When the ring reaches `distance` squares from the knight's center (ms from the wave's start), or null
 * when it never does
 */
export function waveReachMs(distance: number): number | null {
  // The band's radius in squares (the disc is 8 squares wide): 4 · WAVE_BAND · scale
  const scale = distance / (4 * WAVE_BAND);
  if (scale > WAVE_TO) return null;
  const progress = Math.max(0, (scale - WAVE_FROM) / (WAVE_TO - WAVE_FROM));
  const curve = bezier(WAVE_EASING);
  // The first point of the curve at or past that progress
  for (let i = 0; i <= 200; i++) {
    const t = i / 200;
    if (curve.y(t) >= progress) return Math.round(curve.x(t) * WAVE_MS);
  }
  return WAVE_MS;
}

/** A piece's push by the wave: away from the knight, weaker with distance; null for the knight and beyond the ring */
export function wavePush(origin: string, square: string, flipped: boolean): { delayMs: number; x: number; y: number; strength: number } | null {
  if (square === origin) return null;
  const a = displayCell(origin, flipped);
  const b = displayCell(square, flipped);
  const dx = b.col - a.col;
  const dy = b.row - a.row;
  const distance = Math.hypot(dx, dy);
  const delayMs = waveReachMs(distance);
  if (delayMs === null) return null;
  return { delayMs, x: dx / distance, y: dy / distance, strength: Math.max(0.25, 1 - distance / 10) };
}

/** Delay of the hop per square of distance from the knight's landing square, and its strength */
export const HOP_STEP_MS = 28;
export function landingHop(landing: string, square: string): { delayMs: number; strength: number } {
  const distance = Math.hypot(square.charCodeAt(0) - landing.charCodeAt(0), Number(square[1]) - Number(landing[1]));
  return { delayMs: Math.round(distance * HOP_STEP_MS), strength: Math.max(0.2, 1 - distance / 9) };
}

/**
 * When the knight dashes (ms from the showing; the move's prelude): once the pieces the wave pushed are
 * still again, the last being the board's farthest square from the knight (wherever the pieces are, so a
 * given move is always timed the same), and never before IMPACT_LEAD_MS (the impact frame and the wave
 * come first)
 */
export function impactLeadMs(from: string, flipped: boolean): number {
  const lastPush = Math.max(...['a1', 'a8', 'h1', 'h8'].map((corner) => wavePush(from, corner, flipped)?.delayMs ?? WAVE_MS));
  return Math.max(IMPACT_LEAD_MS, IMPACT_WAVE_AT + lastPush + IMPACT_PUSH_MS);
}

/** When the knight lands, and the pieces hop with it (ms from the showing) */
export const landingMs = (from: string, flipped: boolean) => impactLeadMs(from, flipped) + BOARD_ANIMATION_MS;

/** The whole impact: until the farthest piece has hopped */
export const impactMs = (from: string, flipped: boolean) =>
  landingMs(from, flipped) + Math.ceil(Math.hypot(7, 7) * HOP_STEP_MS) + IMPACT_HOP_MS;

/** The longest it can be (a knight in a corner: the wave takes longest to reach the far one) */
export const IMPACT_MAX_LEAD_MS = Math.max(IMPACT_LEAD_MS, IMPACT_WAVE_AT + WAVE_MS + IMPACT_PUSH_MS);
export const IMPACT_MS = IMPACT_MAX_LEAD_MS + BOARD_ANIMATION_MS + Math.ceil(Math.hypot(7, 7) * HOP_STEP_MS) + IMPACT_HOP_MS;

/** The dash's swish starts a little before the knight moves */
export const DASH_SOUND_EARLY_MS = 40;
