import { CSSProperties, useId } from 'react';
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

/**
 * The blade of the iaido effect (only move): after a beat of stillness a bright stroke crosses the
 * whole board along the move's line (from behind the start square, through the end square, past the
 * edges), a glint racing at its tip; the seam glows while the two sides are apart (the tiles' slice,
 * QuakeSquare), then everything fades. Keyframes `ia-*` in index.css; reduced motion hides it.
 */
export function IaidoSlash({ boardWidth, from, to, flipped, color, keep }: IaidoSlashProps) {
  const maskId = `ia-${useId().replace(/:/g, '')}`;
  const cell = boardWidth / 8;
  // The drawing area: the board plus one square of margin on every side, for the overshoot
  const size = boardWidth + 2 * cell;
  const [a, b] = sliceSegment(sliceLine(from, to, flipped), OVERSHOOT);
  const px = (v: number) => (v + 1) * cell;
  const ends = { x1: px(a.x), y1: px(a.y), x2: px(b.x), y2: px(b.y) };
  const style = {
    left: -cell,
    top: -cell,
    '--ia-delay': `${SLICE_STRIKE_AT}ms`,
    filter: `drop-shadow(0 0 4px ${color}) drop-shadow(0 0 10px ${color})`,
  } as CSSProperties;

  return (
    <svg className="absolute z-[9] pointer-events-none overflow-visible" width={size} height={size} style={style} aria-hidden>
      {/* Holes over the moved pieces (not their whole squares, which are cut): the blade passes behind them */}
      <defs>
        <mask id={maskId} maskUnits="userSpaceOnUse" x={0} y={0} width={size} height={size}>
          <rect width={size} height={size} fill="white" />
          {keep.map((square) => {
            const { col, row } = displayCell(square, flipped);
            return (
              <ellipse key={square} cx={px(col + 0.5)} cy={px(row + 0.52)} rx={cell * PIECE_RX} ry={cell * PIECE_RY} fill="black" />
            );
          })}
        </mask>
      </defs>
      <g mask={`url(#${maskId})`}>
        {/* The seam, glowing while the board is cut */}
        <line className="ia-seam" {...ends} stroke={color} strokeWidth={5} strokeLinecap="round" />
        {/* The stroke itself */}
        <line className="ia-strike" {...ends} stroke="#f8fbff" strokeWidth={2.5} strokeLinecap="round" pathLength={1} strokeDasharray="1 1" />
        {/* The glint at the blade's tip */}
        <line className="ia-glint" {...ends} stroke="#ffffff" strokeWidth={6} strokeLinecap="round" pathLength={1} strokeDasharray="0.06 2" />
      </g>
    </svg>
  );
}
