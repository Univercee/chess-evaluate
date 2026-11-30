import { CSSProperties } from 'react';
import { displayCell, sliceLine, sliceSegment } from '../fx/slice';
import { SLICE_STRIKE_AT } from './QuakeBoard';

interface IaidoSlashProps {
  boardWidth: number;
  /** The move: the cut runs through the centers of its squares, start to end */
  from: string;
  to: string;
  flipped: boolean;
  /** Glow color (the class color) */
  color: string;
  /** Squares of the moved pieces: the squares are cut, the blade passes behind the pieces */
  keep: string[];
}

/** How far the stroke runs past the board's edges, in squares */
const OVERSHOOT = 0.6;
/** The piece's outline within its square, roughly (half-axes in squares): the blade's hole */
const PIECE_RX = 0.36;
const PIECE_RY = 0.42;

/** Thickness of the strip the blade is drawn in (px): the glow fades out within it */
const STRIP = 28;

/**
 * The blade of the iaido effect (only move): after a beat of stillness a bright stroke crosses the
 * whole board along the move's line (from behind the start square, through the end square, past the
 * edges), a glint racing at its tip; the seam glows while the two sides are apart (the tiles' slice,
 * QuakeSquare), then everything fades. Keyframes `ia-*` in index.css; reduced motion hides it.
 *
 * Drawn as a thin strip along the line, its parts moved by transform and opacity only, the glow being
 * gradients: an animated SVG stroke under drop-shadow filters is repainted and blurred over the whole
 * board on every frame, the heaviest thing there was for an iPhone.
 */
export function IaidoSlash({ boardWidth, from, to, flipped, color, keep }: IaidoSlashProps) {
  const cell = boardWidth / 8;
  const line = sliceLine(from, to, flipped);
  const [a, b] = sliceSegment(line, OVERSHOOT);
  const length = Math.hypot(b.x - a.x, b.y - a.y) * cell;

  // Holes over the moved pieces (not their whole squares, which are cut): the blade passes behind
  // them. A piece's ellipse as the stretch of the strip it covers.
  const half = 1 / Math.hypot(line.along.x / PIECE_RX, line.along.y / PIECE_RY);
  const stops = keep
    .map((square) => {
      const { col, row } = displayCell(square, flipped);
      return (col + 0.5 - a.x) * line.along.x + (row + 0.5 - a.y) * line.along.y;
    })
    .sort((p, q) => p - q)
    .map((center) => {
      const [start, end] = [((center - half) * cell).toFixed(1), ((center + half) * cell).toFixed(1)];
      return `#000 ${start}px, transparent ${start}px, transparent ${end}px, #000 ${end}px`;
    });
  const mask = `linear-gradient(90deg, ${stops.join(', ')})`;

  const style = {
    left: a.x * cell,
    top: a.y * cell - STRIP / 2,
    width: length,
    height: STRIP,
    transformOrigin: '0 50%',
    transform: `rotate(${Math.atan2(line.along.y, line.along.x)}rad)`,
    maskImage: mask,
    WebkitMaskImage: mask,
    overflow: 'hidden',
    '--ia-delay': `${SLICE_STRIKE_AT}ms`,
    '--ia-travel': `${length.toFixed(1)}px`,
  } as CSSProperties;
  // Across the strip: a bright core fading into the class color's glow
  const beam = (core: string, width: number) =>
    `linear-gradient(${color}00, ${color}40 30%, ${color}b0 calc(50% - ${width / 2 + 1}px), ${core} calc(50% - ${width / 2}px), ${core} calc(50% + ${width / 2}px), ${color}b0 calc(50% + ${width / 2 + 1}px), ${color}40 70%, ${color}00)`;

  return (
    <div className="absolute z-[9] pointer-events-none" style={style} aria-hidden>
      {/* The seam, glowing while the board is cut */}
      <div className="ia-seam absolute inset-0" style={{ background: beam(color, 5) }} />
      {/* The stroke itself */}
      <div className="ia-strike absolute inset-0" style={{ background: beam('#f8fbff', 2.5) }} />
      {/* The glint at the blade's tip */}
      <div className="ia-glint absolute inset-y-0 left-0" style={{ width: '6%', background: beam('#ffffff', 6) }} />
    </div>
  );
}
