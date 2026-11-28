import { useEffect, useId, useState } from 'react';
import { BADGE_INTRO_MOVE, BADGE_INTRO_MS, BOARD_ANIMATION_MS } from './boardConfig';

/**
 * Blunder effect: a red energy barrier rises around the whole board and traps it, drawn as an open
 * box (no top face) in an oblique, isometric-like projection. The board stays flat and is the
 * floor; the four walls stand on its edges and go up and to the right (RISE_X / RISE_Y of the
 * board's width), so the back and right walls reach past the board. The board glows red underneath.
 * The walls have no top edge: each fades out towards its top (an SVG mask with a gradient along the
 * wall's height), and so do the upright edges. Each wall is brightest at its base and along its
 * side edges, with a drifting smoky texture. It rises together with the piece's slide and is fully
 * up when the piece lands, stands still (no flicker), then fades out while the badge moves to the
 * square's corner.
 * Driven by requestAnimationFrame (the wall geometry can't be animated in CSS); the texture drift is
 * a CSS animation (keyframes bc-drift-* in index.css). Remount it (change its key) to replay.
 * Not rendered with reduced motion.
 */

/** The walls rise while the piece slides to its square and are fully up when it lands */
const RISE_MS = BOARD_ANIMATION_MS;
// The walls fade out while the blunder badge moves from the middle of the square to its corner
// (the badge intro starts when the piece lands)
const HOLD_END_MS = BOARD_ANIMATION_MS + BADGE_INTRO_MS * BADGE_INTRO_MOVE;
const END_MS = BOARD_ANIMATION_MS + BADGE_INTRO_MS;
/** Where the top of a wall lands relative to its bottom, as shares of the board's width */
const RISE_X = 0.11 / 1.7;
const RISE_Y = -0.24 / 1.7;

/** Smoky noise, tiled seamlessly: light red, alpha from the noise */
const NOISE = (seed: number, frequency: number) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${frequency}' numOctaves='3' seed='${seed}' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 0.42  0 0 0 0 0.42  0 0 0 1.9 -0.7'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>`
  )}`;
const NOISE_A = NOISE(7, 0.018);
const NOISE_B = NOISE(23, 0.03);
const TILE = 240;

const clamp = (x: number) => Math.min(1, Math.max(0, x));
/** Ease-out: the barrier shoots up and settles exactly as the piece lands */
const easeOutCubic = (x: number) => 1 - (1 - x) ** 3;
const easeInOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);

const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

type Point = [number, number];

export function BlunderCube({ size, freezeAt }: { size: number; /** For tests: show this moment, no animation */ freezeAt?: number }) {
  const [time, setTime] = useState(freezeAt ?? 0);
  const [isDone, setIsDone] = useState(false);
  const id = useId().replace(/:/g, '');

  useEffect(() => {
    if (freezeAt !== undefined) return;
    if (prefersReducedMotion()) {
      setIsDone(true);
      return;
    }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = now - start;
      if (t >= END_MS) {
        setIsDone(true);
        return;
      }
      setTime(t);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [freezeAt]);

  if (isDone) return null;

  const rise = easeOutCubic(clamp(time / RISE_MS));
  const opacity = time < RISE_MS / 2 ? (2 * time) / RISE_MS : time < HOLD_END_MS ? 1 : 1 - easeInOut(clamp((time - HOLD_END_MS) / (END_MS - HOLD_END_MS)));
  // Edges blaze as the barrier goes up, then settle to a steady glow
  const blaze = 1 - clamp((time - RISE_MS) / 500);

  // Floor corners (the board); the walls rise from its edges by the vector (dx, dy)
  const s = size;
  const pad = Math.ceil(s * Math.max(RISE_X, -RISE_Y)) + 24; // room for the glow
  const dx = s * RISE_X * rise;
  const dy = s * RISE_Y * rise;
  const full = s + 2 * pad;
  const corner: Point[] = [
    [pad, pad], // 0: top left
    [pad + s, pad], // 1: top right
    [pad + s, pad + s], // 2: bottom right
    [pad, pad + s], // 3: bottom left
  ];
  const up = ([x, y]: Point): Point => [x + dx, y + dy];

  // Far walls first (seen from inside: back, left), near walls over them (right, front)
  const wallDefs: { from: number; to: number; shade: number }[] = [
    { from: 0, to: 1, shade: 0.85 }, // back
    { from: 3, to: 0, shade: 0.7 }, // left
    { from: 1, to: 2, shade: 1 }, // right
    { from: 3, to: 2, shade: 0.95 }, // front
  ];
  const walls = wallDefs.map(({ from, to, shade }) => {
    const p1 = corner[from];
    const p2 = corner[to];
    // The wall's height direction: the rise vector without its part along the base edge, so the
    // fade's lines run parallel to the base
    const ex = p2[0] - p1[0];
    const ey = p2[1] - p1[1];
    const along = (dx * ex + dy * ey) / (ex * ex + ey * ey);
    const top: Point = [p1[0] + dx - along * ex, p1[1] + dy - along * ey];
    return { points: [p1, p2, up(p2), up(p1)], p1, p2, top, shade };
  });

  const svgPoints = (points: Point[]) => points.map(([x, y]) => `${x},${y}`).join(' ');
  const glow = 2 + 5 * blaze;
  const edgeColor = `rgb(255, ${Math.round(130 + 100 * blaze)}, ${Math.round(120 + 100 * blaze)})`;
  const edgeWidth = 2 + 1.5 * blaze;

  return (
    // Reaches past the board (over the evaluation bar side and the top player row); Root clips it at
    // the page's sides so it never adds a horizontal scrollbar
    <div className="absolute z-[8] pointer-events-none" style={{ left: -pad, top: -pad, width: full, height: full, opacity }}>
      {/* The board itself glows red, strongest along its edges */}
      <div
        className="absolute"
        style={{
          left: pad,
          top: pad,
          width: s,
          height: s,
          background: 'rgba(225, 20, 30, 0.2)',
          boxShadow: 'inset 0 0 46px 6px rgba(255, 25, 25, 0.55)',
        }}
      />
      <svg className="absolute inset-0" width={full} height={full}>
        <defs>
          <pattern id={`${id}-smoke-a`} patternUnits="userSpaceOnUse" width={TILE} height={TILE}>
            <image href={NOISE_A} width={TILE} height={TILE} />
          </pattern>
          <pattern id={`${id}-smoke-b`} patternUnits="userSpaceOnUse" width={TILE} height={TILE}>
            <image href={NOISE_B} width={TILE} height={TILE} />
          </pattern>
          {walls.map((w, k) => (
            <g key={k}>
              {/* Opaque at the base, gone at the top: applied to everything on the wall */}
              <linearGradient id={`${id}-fade-${k}`} gradientUnits="userSpaceOnUse" x1={w.p1[0]} y1={w.p1[1]} x2={w.top[0]} y2={w.top[1]}>
                <stop offset="0" stopColor="#fff" stopOpacity={1} />
                <stop offset="0.35" stopColor="#fff" stopOpacity={0.7} />
                <stop offset="1" stopColor="#fff" stopOpacity={0} />
              </linearGradient>
              <mask id={`${id}-mask-${k}`} maskUnits="userSpaceOnUse" x={0} y={0} width={full} height={full}>
                <polygon points={svgPoints(w.points)} fill={`url(#${id}-fade-${k})`} />
              </mask>
              <clipPath id={`${id}-clip-${k}`}>
                <polygon points={svgPoints(w.points)} />
              </clipPath>
              {/* Bright along both side edges, clear in the middle */}
              <linearGradient id={`${id}-side-${k}`} gradientUnits="userSpaceOnUse" x1={w.p1[0]} y1={w.p1[1]} x2={w.p2[0]} y2={w.p2[1]}>
                <stop offset="0" stopColor="rgb(255, 90, 80)" stopOpacity={0.6} />
                <stop offset="0.14" stopColor="rgb(255, 40, 40)" stopOpacity={0} />
                <stop offset="0.86" stopColor="rgb(255, 40, 40)" stopOpacity={0} />
                <stop offset="1" stopColor="rgb(255, 90, 80)" stopOpacity={0.6} />
              </linearGradient>
            </g>
          ))}
        </defs>
        {walls.map((w, k) => (
          <g key={k} mask={`url(#${id}-mask-${k})`}>
            <polygon points={svgPoints(w.points)} fill="rgb(230, 30, 40)" fillOpacity={0.55 * w.shade} />
            <polygon points={svgPoints(w.points)} fill={`url(#${id}-side-${k})`} />
            {/* Smoke drifting over the wall in two layers, opposite ways */}
            <g clipPath={`url(#${id}-clip-${k})`} style={{ mixBlendMode: 'screen' }} opacity={0.45}>
              <rect className="bc-drift-a" x={-TILE} y={-TILE} width={full + 2 * TILE} height={full + 2 * TILE} fill={`url(#${id}-smoke-a)`} />
              <rect className="bc-drift-b" x={-TILE} y={-TILE} width={full + 2 * TILE} height={full + 2 * TILE} fill={`url(#${id}-smoke-b)`} opacity={0.7} />
            </g>
          </g>
        ))}
      </svg>
      {/* Glowing edges: the board's outline and the upright edges fading out upwards; no top edge */}
      <svg className="absolute inset-0" width={full} height={full} style={{ overflow: 'visible', filter: `drop-shadow(0 0 ${glow}px rgba(255, 40, 40, 0.95))` }}>
        <defs>
          {corner.map((c, k) => {
            const end = up(c);
            return (
              <linearGradient key={k} id={`${id}-edge-${k}`} gradientUnits="userSpaceOnUse" x1={c[0]} y1={c[1]} x2={end[0]} y2={end[1]}>
                <stop offset="0" stopColor={edgeColor} stopOpacity={1} />
                <stop offset="0.45" stopColor={edgeColor} stopOpacity={0.6} />
                <stop offset="1" stopColor={edgeColor} stopOpacity={0} />
              </linearGradient>
            );
          })}
        </defs>
        <rect x={pad} y={pad} width={s} height={s} fill="none" stroke={edgeColor} strokeWidth={edgeWidth} />
        {corner.map((c, k) => {
          const end = up(c);
          return <line key={k} x1={c[0]} y1={c[1]} x2={end[0]} y2={end[1]} stroke={`url(#${id}-edge-${k})`} strokeWidth={edgeWidth} strokeLinecap="round" />;
        })}
      </svg>
    </div>
  );
}
