import { CSSProperties, useMemo } from 'react';
import { impactLeadMs, WAVE_EASING, WAVE_MS } from '../fx/impact';
import { displayCell } from '../fx/slice';
import {
  BOARD_ANIMATION_MS,
  IMPACT_BURST_AT,
  IMPACT_FLARE_AT,
  IMPACT_FRAME_AT,
  IMPACT_FRAME_MS,
  IMPACT_WAVE_AT,
} from './boardConfig';

interface KnightImpactProps {
  /** The knight's move */
  from: string;
  to: string;
  boardWidth: number;
  flipped: boolean;
}

/**
 * Where the knight's eye is within its square (react-chessboard's default pieces: the eye at 14.5, 15.5
 * of their 45×45 view box, the same for both colors; pieces aren't turned with the board)
 */
const EYE_X = 14.5 / 45;
const EYE_Y = 15.5 / 45;

const RED = '#ff1f3d';
const WAVE = '#ff3d9a';
const WAVE_EDGE = '#9b4dff';

/** A streak's profile across it: red glow, then a white-hot core */
const flare = (across: string) =>
  `linear-gradient(${across}, transparent 0%, ${RED}40 18%, ${RED}d9 36%, #ffd9de 45%, #fff 50%, #ffd9de 55%, ${RED}d9 64%, ${RED}40 82%, transparent 100%)`;
/** A streak tapers to nothing towards its ends (a still mask) */
const TAPER = (along: string) => `linear-gradient(${along}, transparent 0%, #000 28%, #000 72%, transparent 100%)`;

/** The impact frame: the board as ink on paper (gray, bright, hard contrast) */
const INK_FILTER = 'grayscale(1) brightness(1.45) contrast(6)';

/** A fixed pseudo-random sequence: the ink strokes look the same every time */
function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

/**
 * Brush strokes bursting out from the eye (in % of the board): ragged wedges, thin near the eye, wide
 * and broken at the far end, as in an ink impact frame
 */
function inkStrokes(ex: number, ey: number): string[] {
  const random = seeded(7);
  const strokes: string[] = [];
  const count = 46;
  const steps = 9;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + (random() - 0.5) * 0.12;
    // Most start close to the eye, some farther out (strokes coming in from the edges)
    const near = random() < 0.7 ? 8 + random() * 14 : 26 + random() * 30;
    const far = 150;
    const width = 0.02 + random() * 0.075;
    const point = (r: number, a: number) => `${(ex + Math.cos(a) * r).toFixed(1)},${(ey + Math.sin(a) * r).toFixed(1)}`;
    // Each side widens outwards, frayed: a dry brush's bristles leave teeth along the edge
    const side = (sign: number) =>
      Array.from({ length: steps }, (_, k) => {
        const step = (k + 1) / steps;
        const r = near + (far - near) * step ** 0.8;
        const tooth = k % 2 ? random() * 0.9 : -random() * 0.5;
        return point(r, angle + sign * width * (step ** 0.7 + tooth * 0.5));
      });
    strokes.push([point(near, angle), ...side(1), ...side(-1).reverse()].join(' '));
  }
  return strokes;
}

/** An inline CSS animation (keyframes ik-* in index.css) starting `at` ms after the showing */
const run = (name: string, ms: number, at: number, easing = 'linear', fill = 'forwards') => `${name} ${ms}ms ${easing} ${at}ms ${fill}`;

/**
 * The impact prelude of a brilliant knight move (move effect "impact"), played before the move while the
 * board still shows the knight on its square: its eye lights up red and bursts, an ink impact frame
 * flashes (the board in black and white with brush strokes bursting from the eye, a red cross on it), a
 * shockwave runs out from the knight (pushing the pieces: QuakeBoard's impact), then the knight dashes to its square (the board's own slide)
 * leaving a red trail. Timings in boardConfig.ts (IMPACT_*), keyframes ik-* in index.css.
 *
 * Every part is an HTML layer moved by transform and opacity only, the glows are gradients. The one
 * filter is the impact frame's backdrop: shown still for IMPACT_FRAME_MS, never animated.
 */
export function KnightImpact({ from, to, boardWidth, flipped }: KnightImpactProps) {
  const cell = boardWidth / 8;
  const start = displayCell(from, flipped);
  const end = displayCell(to, flipped);
  const ex = (start.col + EYE_X) * cell;
  const ey = (start.row + EYE_Y) * cell;
  const strokes = useMemo(() => inkStrokes((ex / boardWidth) * 100, (ey / boardWidth) * 100), [ex, ey, boardWidth]);
  const at = (x: number, y: number, width: number, height = width): CSSProperties => ({
    left: x - width / 2,
    top: y - height / 2,
    width,
    height,
  });

  // The knight's center, where the shockwave starts and the dash begins
  const cx = (start.col + 0.5) * cell;
  const cy = (start.row + 0.5) * cell;
  const dx = (end.col - start.col) * cell;
  const dy = (end.row - start.row) * cell;
  const dash = Math.hypot(dx, dy);
  const wave = boardWidth;
  const trail = cell * 0.42;

  const frame = `${IMPACT_FRAME_MS}ms linear ${IMPACT_FRAME_AT}ms`;
  return (
    <div className="absolute inset-0 overflow-hidden z-[11] pointer-events-none" data-fx="impact" aria-hidden="true">
      {/* The impact frame: the board under it in ink, and the strokes bursting from the eye */}
      <div
        className="ik-frame absolute inset-0"
        style={{ backdropFilter: INK_FILTER, WebkitBackdropFilter: INK_FILTER, background: 'rgba(255,255,255,0.06)', animation: `ik-on ${frame}` }}
      />
      <svg
        className="ik-frame absolute inset-0"
        viewBox="0 0 100 100"
        width="100%"
        height="100%"
        style={{ transformOrigin: `${ex}px ${ey}px`, animation: `ik-ink ${frame}` }}
      >
        {strokes.map((points, i) => (
          <polygon key={i} points={points} fill="#0b0b0f" opacity={i % 3 === 0 ? 0.7 : 0.92} />
        ))}
      </svg>

      {/* The shockwave and the board flushed with its color */}
      <div
        className="absolute inset-0 opacity-0"
        style={{
          background: `radial-gradient(circle at ${cx}px ${cy}px, ${WAVE}73, ${WAVE_EDGE}40 45%, transparent 80%)`,
          animation: run('ik-tint', 520, IMPACT_WAVE_AT, 'ease-out'),
        }}
      />
      <div
        className="absolute rounded-full opacity-0"
        style={{
          ...at(cx, cy, wave),
          background: `radial-gradient(circle, transparent 50%, ${WAVE_EDGE}33 56%, ${WAVE}d9 63%, #ffe6f3 65%, ${WAVE}b3 67%, ${WAVE_EDGE}40 72%, transparent 78%)`,
          animation: run('ik-wave', WAVE_MS, IMPACT_WAVE_AT, `cubic-bezier(${WAVE_EASING.join(', ')})`),
        }}
      />

      {/* The red cross on the eye: a long horizontal streak across the board and a shorter vertical one,
          each a white-hot core in a red glow, tapering to their ends */}
      <div
        className="absolute opacity-0"
        style={{
          ...at(ex, ey, boardWidth * 2.4, cell * 0.62),
          background: flare('180deg'),
          maskImage: TAPER('90deg'),
          WebkitMaskImage: TAPER('90deg'),
          animation: run('ik-flare-h', 560, IMPACT_FLARE_AT, 'ease-out'),
        }}
      />
      <div
        className="absolute opacity-0"
        style={{
          ...at(ex, ey, cell * 0.5, boardWidth * 1.4),
          background: flare('90deg'),
          maskImage: TAPER('180deg'),
          WebkitMaskImage: TAPER('180deg'),
          animation: run('ik-flare-v', 560, IMPACT_FLARE_AT, 'ease-out'),
        }}
      />

      {/* The eye lights up and bursts */}
      <div
        className="absolute rounded-full opacity-0"
        style={{
          ...at(ex, ey, cell * 0.8),
          background: `radial-gradient(circle, #fff 0%, ${RED} 14%, ${RED}99 30%, ${RED}26 55%, transparent 70%)`,
          animation: run('ik-eye', 560, 0),
        }}
      />
      <div
        className="absolute rounded-full opacity-0"
        style={{
          ...at(ex, ey, cell * 1.7),
          background: `radial-gradient(circle, transparent 38%, ${RED}cc 48%, #ffd7dd 52%, ${RED}99 58%, transparent 70%)`,
          animation: run('ik-burst', 280, IMPACT_BURST_AT, 'ease-out'),
        }}
      />
      <div className="absolute opacity-0" style={{ ...at(ex, ey, cell * 1.5), animation: run('ik-sparks', 300, IMPACT_BURST_AT, 'ease-out') }}>
        <svg viewBox="-50 -50 100 100" width="100%" height="100%">
          {Array.from({ length: 10 }, (_, i) => (
            <path key={i} d="M0 -6 L2.2 -50 L0 -44 L-2.2 -50 Z" fill={i % 2 ? '#ffd0d6' : RED} transform={`rotate(${i * 36 + (i % 2) * 11})`} />
          ))}
        </svg>
      </div>

      {/* The dash: a red trail from the knight's square to its target, drawn while the piece slides */}
      <div
        className="absolute"
        style={{ left: cx, top: cy - trail / 2, width: dash, height: trail, transform: `rotate(${Math.atan2(dy, dx)}rad)`, transformOrigin: '0 50%' }}
      >
        <div
          className="w-full h-full rounded-full opacity-0"
          style={{
            transformOrigin: '0 50%',
            background: `linear-gradient(90deg, transparent, ${RED}99 25%, ${RED} 60%, #ffd9de 88%, #fff 100%)`,
            animation: run('ik-trail', BOARD_ANIMATION_MS + 280, impactLeadMs(from, flipped)),
          }}
        />
      </div>
    </div>
  );
}
