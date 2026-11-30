import { CSSProperties, useEffect, useId, useMemo, useRef, useState } from 'react';
import SMOKE_A from '../assets/fx/smoke-a.webp';
import SMOKE_B from '../assets/fx/smoke-b.webp';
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
 *
 * Kept cheap per frame (it plays next to the piece's slide and the badge intro, on phones too):
 * everything is drawn once, at full height, and then only moved by the compositor (Web Animations of
 * transform and opacity); React renders it once. A wall rises as its own layer by an affine transform
 * that keeps its base and shortens its height (riseMatrix), and so do the upright edges. The glow of the
 * edges is wide translucent strokes, not a filter, and the smoke's noise is a bitmap (smoke-*.webp,
 * made from feTurbulence): Safari computes SVG filters on the CPU, at 3x, whenever it paints them.
 * The smoke drifts as two HTML layers (keyframes bc-drift-* in index.css) under one CSS mask in the
 * shape of the walls at full height, without a blend mode (it would read back what is under it).
 * Remount it (change its key) to replay. Not rendered with reduced motion.
 */

/** The walls rise while the piece slides to its square and are fully up when it lands */
const RISE_MS = BOARD_ANIMATION_MS;
// The walls fade out while the blunder badge moves from the middle of the square to its corner
// (the badge intro starts when the piece lands)
const HOLD_END_MS = BOARD_ANIMATION_MS + BADGE_INTRO_MS * BADGE_INTRO_MOVE;
const END_MS = BOARD_ANIMATION_MS + BADGE_INTRO_MS;
/** The edges blaze as the barrier goes up, then settle to a steady glow over this long */
const BLAZE_MS = 500;
/** The smoke appears once the walls are up */
const SMOKE_IN_MS = 160;
/** Where the top of a wall lands relative to its bottom, as shares of the board's width */
const RISE_X = 0.11 / 1.7;
const RISE_Y = -0.24 / 1.7;

/** Smoky noise, tiled seamlessly: light red, alpha from the noise */
const TILE = 240;
/** How far the smoke's layers reach past the box: their drift (bc-drift-*), no more, to keep them small */
const DRIFT = 40;

// Decoded ahead, when the module loads, rather than in the frame the barrier appears
if (typeof Image !== 'undefined') {
  for (const src of [SMOKE_A, SMOKE_B]) {
    const image = new Image(TILE, TILE);
    image.src = src;
    image.decode?.().catch(() => {});
  }
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));
/** Ease-out: the barrier shoots up and settles exactly as the piece lands */
const easeOutCubic = (x: number) => 1 - (1 - x) ** 3;
const easeInOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);

const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

type Point = [number, number];

/** The barrier's overall opacity at time t (also the keyframes of its fade) */
function barrierOpacity(t: number) {
  if (t < RISE_MS / 2) return (2 * t) / RISE_MS;
  if (t < HOLD_END_MS) return 1;
  return 1 - easeInOut(clamp((t - HOLD_END_MS) / (END_MS - HOLD_END_MS)));
}

/** Corners of the floor (the board) and the walls on its edges, at full height */
function geometry(s: number, pad: number) {
  const dx = s * RISE_X;
  const dy = s * RISE_Y;
  const corner: Point[] = [
    [pad, pad], // 0: top left
    [pad + s, pad], // 1: top right
    [pad + s, pad + s], // 2: bottom right
    [pad, pad + s], // 3: bottom left
  ];
  const up = ([x, y]: Point): Point => [x + dx, y + dy];
  // Far walls first (seen from inside: back, left), near walls over them (right, front)
  const wallDefs = [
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
    return { points: [p1, p2, up(p2), up(p1)], p1, p2, top, shade, horizontal: ey === 0 };
  });
  return { corner, walls };
}

const svgPoints = (points: Point[]) => points.map(([x, y]) => `${x},${y}`).join(' ');

/** Each wall's shape at full height, opaque at the base and gone at the top: the smoke's mask */
function smokeMask(s: number, pad: number, full: number) {
  const { walls } = geometry(s, pad);
  const defs = walls
    .map(
      (w, k) =>
        `<linearGradient id='f${k}' gradientUnits='userSpaceOnUse' x1='${w.p1[0]}' y1='${w.p1[1]}' x2='${w.top[0]}' y2='${w.top[1]}'><stop offset='0' stop-color='#fff'/><stop offset='0.35' stop-color='#fff' stop-opacity='0.7'/><stop offset='1' stop-color='#fff' stop-opacity='0'/></linearGradient>`
    )
    .join('');
  const shapes = walls.map((w, k) => `<polygon points='${svgPoints(w.points)}' fill='url(#f${k})'/>`).join('');
  return `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='${full}' height='${full}' viewBox='0 0 ${full} ${full}'><defs>${defs}</defs>${shapes}</svg>`
  )}")`;
}

/**
 * A wall at height `rise` (0…1) as a transform of the full wall, around a corner of its base: the base
 * stays, the height vector (RISE_X, RISE_Y) shrinks to `rise` of itself
 */
function riseMatrix(horizontal: boolean, rise: number) {
  return horizontal
    ? `matrix(1, 0, ${((rise - 1) * RISE_X) / RISE_Y}, ${rise}, 0, 0)`
    : `matrix(${rise}, ${((rise - 1) * RISE_Y) / RISE_X}, 0, 1, 0, 0)`;
}

/** The rise is sampled (its easing and the shear aren't linear), and never quite flat: a flat matrix
 *  can't be interpolated */
const RISE_SAMPLES = Array.from({ length: 13 }, (_, i) => i / 12);
const riseAt = (f: number) => Math.max(0.05, easeOutCubic(f));

const EDGE_STEADY = 'rgb(255, 130, 120)';
const EDGE_BLAZE = 'rgb(255, 230, 220)';
const EDGE_GLOW = 'rgb(255, 40, 40)';
/** An edge's glow: strokes on top of each other, [width, opacity], wide and faint to thin and bright */
const GLOW_STROKES = [
  [15, 0.08],
  [11, 0.12],
  [7, 0.3],
];
/** Height (px) of an upright edge's box: room for the glow */
const UPRIGHT = 16;

/** The glowing edges: the board's outline and the upright edges fading out upwards; no top edge */
function Edges({ id, s, pad, full, blaze }: { id: string; s: number; pad: number; full: number; blaze: boolean }) {
  const { corner } = geometry(s, pad);
  const strokes = [
    ...GLOW_STROKES.map(([width, opacity]) => ({ stroke: EDGE_GLOW, strokeOpacity: opacity, strokeWidth: blaze ? width : width * 0.6 })),
    { stroke: blaze ? EDGE_BLAZE : EDGE_STEADY, strokeOpacity: 1, strokeWidth: blaze ? 3.5 : 2 },
  ];
  const length = s * Math.hypot(RISE_X, RISE_Y);
  const angle = Math.atan2(RISE_Y, RISE_X);
  return (
    <>
      <svg className="absolute inset-0" width={full} height={full}>
        {strokes.map((stroke, i) => (
          <rect key={i} x={pad} y={pad} width={s} height={s} fill="none" strokeLinejoin="round" {...stroke} />
        ))}
      </svg>
      {corner.map(([x, y], k) => (
        <div
          key={k}
          className="absolute"
          style={{ left: x, top: y - UPRIGHT / 2, width: length, height: UPRIGHT, transformOrigin: '0 50%', transform: `rotate(${angle}rad)` }}
        >
          <div data-rise="edge" className="absolute inset-0" style={{ transformOrigin: '0 50%', willChange: 'transform' }}>
            <svg className="block" width={length} height={UPRIGHT}>
              <defs>
                <linearGradient id={`${id}-up-${k}`} gradientUnits="userSpaceOnUse" x1={0} y1={0} x2={length} y2={0}>
                  <stop offset="0" stopColor="#fff" />
                  <stop offset="0.45" stopColor="#fff" stopOpacity={0.6} />
                  <stop offset="1" stopColor="#fff" stopOpacity={0} />
                </linearGradient>
                <mask id={`${id}-upmask-${k}`} maskUnits="userSpaceOnUse" x={0} y={0} width={length} height={UPRIGHT}>
                  <rect width={length} height={UPRIGHT} fill={`url(#${id}-up-${k})`} />
                </mask>
              </defs>
              <g mask={`url(#${id}-upmask-${k})`}>
                {strokes.map((stroke, i) => (
                  <line key={i} x1={0} y1={UPRIGHT / 2} x2={length} y2={UPRIGHT / 2} {...stroke} />
                ))}
              </g>
            </svg>
          </div>
        </div>
      ))}
    </>
  );
}

export function BlunderCube({ size, freezeAt }: { size: number; /** For tests: show this moment, no animation */ freezeAt?: number }) {
  const [isDone, setIsDone] = useState(false);
  const id = useId().replace(/:/g, '');
  const rootRef = useRef<HTMLDivElement>(null);
  const blazeRef = useRef<HTMLDivElement>(null);
  const smokeRef = useRef<HTMLDivElement>(null);

  const s = size;
  const pad = Math.ceil(s * Math.max(RISE_X, -RISE_Y)) + 24; // room for the glow
  const full = s + 2 * pad;
  const mask = useMemo(() => smokeMask(s, pad, full), [s, pad, full]);
  const { walls } = useMemo(() => geometry(s, pad), [s, pad]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (prefersReducedMotion()) {
      setIsDone(true);
      return;
    }
    const timing = { duration: END_MS, fill: 'both' } as const;
    const at = (t: number) => t / END_MS;
    const animations = [
      root.animate(
        [0, RISE_MS / 2, HOLD_END_MS, ...[0.25, 0.5, 0.75].map((f) => HOLD_END_MS + f * (END_MS - HOLD_END_MS)), END_MS].map((t) => ({
          offset: at(t),
          opacity: barrierOpacity(t),
        })),
        timing
      ),
      blazeRef.current?.animate(
        [{ opacity: 1 }, { offset: at(RISE_MS), opacity: 1 }, { offset: at(RISE_MS + BLAZE_MS), opacity: 0 }, { opacity: 0 }],
        timing
      ),
      smokeRef.current?.animate(
        [{ opacity: 0 }, { offset: at(RISE_MS), opacity: 0 }, { offset: at(RISE_MS + SMOKE_IN_MS), opacity: 1 }, { opacity: 1 }],
        timing
      ),
      ...Array.from(root.querySelectorAll<HTMLElement>('[data-rise]'), (el) =>
        el.animate(
          RISE_SAMPLES.map((f) => ({
            offset: f,
            transform: el.dataset.rise === 'edge' ? `scaleX(${riseAt(f)})` : riseMatrix(el.dataset.rise === 'h', riseAt(f)),
          })),
          { duration: RISE_MS, fill: 'both' }
        )
      ),
    ];
    if (freezeAt !== undefined) {
      for (const animation of animations) {
        animation?.pause();
        if (animation) animation.currentTime = freezeAt;
      }
    }
    const done = freezeAt === undefined ? window.setTimeout(() => setIsDone(true), END_MS) : undefined;
    return () => {
      window.clearTimeout(done);
      animations.forEach((a) => a?.cancel());
    };
  }, [freezeAt]);

  if (isDone) return null;

  return (
    // Reaches past the board (over the evaluation bar side and the top player row); Root clips it at
    // the page's sides so it never adds a horizontal scrollbar
    <div
      ref={rootRef}
      className="absolute z-[8] pointer-events-none"
      style={{ left: -pad, top: -pad, width: full, height: full, willChange: 'opacity', opacity: 0 }}
    >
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
      {/* The walls, each a layer of its own size */}
      {walls.map((w, k) => {
        const xs = w.points.map(([x]) => x);
        const ys = w.points.map(([, y]) => y);
        const [left, top] = [Math.min(...xs), Math.min(...ys)];
        const [width, height] = [Math.max(...xs) - left, Math.max(...ys) - top];
        const style: CSSProperties = { left, top, width, height, transformOrigin: `${w.p1[0] - left}px ${w.p1[1] - top}px`, willChange: 'transform' };
        return (
          <div key={k} data-rise={w.horizontal ? 'h' : 'v'} className="absolute" style={style}>
            <svg className="block" width={width} height={height} viewBox={`${left} ${top} ${width} ${height}`}>
              <defs>
                {/* Opaque at the base, gone at the top: applied to everything on the wall */}
                <linearGradient id={`${id}-fade-${k}`} gradientUnits="userSpaceOnUse" x1={w.p1[0]} y1={w.p1[1]} x2={w.top[0]} y2={w.top[1]}>
                  <stop offset="0" stopColor="#fff" stopOpacity={1} />
                  <stop offset="0.35" stopColor="#fff" stopOpacity={0.7} />
                  <stop offset="1" stopColor="#fff" stopOpacity={0} />
                </linearGradient>
                <mask id={`${id}-mask-${k}`} maskUnits="userSpaceOnUse" x={left} y={top} width={width} height={height}>
                  <polygon points={svgPoints(w.points)} fill={`url(#${id}-fade-${k})`} />
                </mask>
                {/* Bright along both side edges, clear in the middle */}
                <linearGradient id={`${id}-side-${k}`} gradientUnits="userSpaceOnUse" x1={w.p1[0]} y1={w.p1[1]} x2={w.p2[0]} y2={w.p2[1]}>
                  <stop offset="0" stopColor="rgb(255, 90, 80)" stopOpacity={0.6} />
                  <stop offset="0.14" stopColor="rgb(255, 40, 40)" stopOpacity={0} />
                  <stop offset="0.86" stopColor="rgb(255, 40, 40)" stopOpacity={0} />
                  <stop offset="1" stopColor="rgb(255, 90, 80)" stopOpacity={0.6} />
                </linearGradient>
              </defs>
              <g mask={`url(#${id}-mask-${k})`}>
                <polygon points={svgPoints(w.points)} fill="rgb(230, 30, 40)" fillOpacity={0.55 * w.shade} />
                <polygon points={svgPoints(w.points)} fill={`url(#${id}-side-${k})`} />
              </g>
            </svg>
          </div>
        );
      })}
      {/* Smoke drifting over the walls in two layers, opposite ways, under a mask of the walls at full
          height (it shows once they are up) */}
      <div
        ref={smokeRef}
        className="absolute inset-0 overflow-hidden"
        style={{
          WebkitMaskImage: mask,
          maskImage: mask,
          maskSize: '100% 100%',
          WebkitMaskSize: '100% 100%',
          willChange: 'opacity',
          opacity: 0,
        }}
      >
        <div className="bc-drift-a absolute" style={{ inset: -DRIFT, backgroundImage: `url("${SMOKE_A}")`, backgroundSize: `${TILE}px ${TILE}px`, opacity: 0.45 }} />
        <div className="bc-drift-b absolute" style={{ inset: -DRIFT, backgroundImage: `url("${SMOKE_B}")`, backgroundSize: `${TILE}px ${TILE}px`, opacity: 0.45 * 0.7 }} />
      </div>
      {/* The edges at their steady glow, and their blaze on top, fading out after the rise */}
      <Edges id={`${id}-a`} s={s} pad={pad} full={full} blaze={false} />
      <div ref={blazeRef} className="absolute inset-0" style={{ willChange: 'opacity' }}>
        <Edges id={`${id}-b`} s={s} pad={pad} full={full} blaze />
      </div>
    </div>
  );
}
