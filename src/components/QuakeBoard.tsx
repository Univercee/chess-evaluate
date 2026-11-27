import { createContext, CSSProperties, forwardRef, ReactNode, useContext } from 'react';
import { BOARD_ANIMATION_MS } from './boardConfig';

/**
 * "Earthquake" board: the squares are tiles that can jump. react-chessboard paints each square's
 * color on an outer element that stays put and lets us replace the inner one (customSquare), which
 * holds the piece. So the analysis board makes the outer squares transparent (QUAKE_BOARD_PROPS) and
 * QuakeSquare paints the color itself: tile = color + square tint + piece, all moving together,
 * over a dark board background that shows through the gaps.
 *
 * A quake (QuakeContext) starts at a square: each tile jumps, tilts and settles with damped
 * oscillations, later and weaker the farther it is, and flashes in the quake's color as it jumps.
 * Keyframes `qk-*` are in index.css; reduced motion turns them off.
 */

/** What react-chessboard passes to a customSquare (its CustomSquareProps, not exported by the package) */
interface SquareProps {
  children?: ReactNode;
  square: string;
  squareColor: 'white' | 'black';
  style: Record<string, string | number>;
}

/** Default react-chessboard square colors, now painted by the tiles */
const LIGHT = '#f0d9b5';
const DARK = '#b58863';
/** Delay (ms) per square of distance: the wave's speed */
const STEP_MS = 60;
/** One tile's jump and settle; must match qk-tile / qk-flash in index.css */
const TILE_MS = 700;
/** Farthest distance between two squares (a1-h8) */
const MAX_DISTANCE = Math.hypot(7, 7);

/** How long a quake lasts, from its start, including the wait for the moving piece */
export const QUAKE_MS = BOARD_ANIMATION_MS + Math.ceil(MAX_DISTANCE * STEP_MS) + TILE_MS;

export interface Quake {
  /** Changes for every quake, so tiles restart their animation */
  id: number;
  /** Square it starts from, e.g. "e4" */
  origin: string;
  /** Flash color (any CSS color) */
  color: string;
}

export const QuakeContext = createContext<Quake | null>(null);

/** Chessboard props for tile squares: transparent outer squares over a dark background */
export const QUAKE_BOARD_PROPS = {
  customDarkSquareStyle: { backgroundColor: 'transparent' },
  customLightSquareStyle: { backgroundColor: 'transparent' },
} as const;
export const QUAKE_BOARD_BACKGROUND = '#0b1220';

const coords = (square: string) => [square.charCodeAt(0) - 97, Number(square[1]) - 1] as const;

/** Tilt direction per square, fixed so a tile always tilts the same way */
const tiltSign = (square: string) => ((square.charCodeAt(0) + Number(square[1])) % 2 ? 1 : -1);

/**
 * A square as a tile (react-chessboard customSquare). Keep this component stable (defined at module
 * level): the quake comes in through QuakeContext.
 */
export const QuakeSquare = forwardRef<HTMLDivElement, SquareProps>(function QuakeSquare(
  { children, square, squareColor, style },
  ref
) {
  const quake = useContext(QuakeContext);
  const tileStyle: CSSProperties = { backgroundColor: squareColor === 'black' ? DARK : LIGHT };
  let className = 'qk-tile';

  if (quake) {
    const [fx, fy] = coords(quake.origin);
    const [x, y] = coords(square);
    const distance = Math.hypot(x - fx, y - fy);
    const strength = 1 - distance / (MAX_DISTANCE + 2);
    const size = typeof style.width === 'number' ? style.width : 60;
    Object.assign(tileStyle, {
      animationDelay: `${BOARD_ANIMATION_MS + distance * STEP_MS}ms`,
      '--qk-lift': `${(size * 0.22 * strength).toFixed(1)}px`,
      '--qk-tilt': `${(4 * strength * tiltSign(square)).toFixed(2)}deg`,
      '--qk-flash': quake.color,
    } as CSSProperties);
    className = 'qk-tile qk-quaking';
  }

  return (
    // key: a new quake remounts the tile, so its animation restarts
    <div key={quake?.id ?? 0} className={className} style={tileStyle}>
      <div ref={ref} style={style}>
        {children}
      </div>
    </div>
  );
});
