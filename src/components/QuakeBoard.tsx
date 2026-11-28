import { createContext, CSSProperties, forwardRef, ReactNode, useContext } from 'react';
import { BOARD_ANIMATION_MS } from './boardConfig';
import { displayCell, sliceLine, tileParts } from '../fx/slice';

/**
 * "Earthquake" board: the squares are tiles that can jump. react-chessboard paints each square's
 * color on an outer element that stays put and lets us replace the inner one (customSquare), which
 * holds the piece. So the analysis board makes the outer squares transparent (QUAKE_BOARD_PROPS) and
 * QuakeSquare paints the color itself: tile = color + square tint + piece, all moving together,
 * over a dark board background that shows through the gaps.
 *
 * The tiles play one animation at a time (QuakeContext, a TileFx):
 * - a quake starts at a square: each tile jumps, tilts and settles with damped oscillations, later
 *   and weaker the farther it is, and flashes in the quake's color as it jumps (keyframes `qk-*`);
 * - a slice cuts the board along the move's line (through the centers of its start and end squares,
 *   src/fx/slice.ts): at the blade's strike (IaidoSlash) the board darkens, then the two sides slide
 *   apart along the cut, hold, close and brighten again (keyframes `sl-*`). A tile the line crosses
 *   is drawn as its two clipped pieces. The moved piece's square is cut too, but the piece itself is
 *   drawn apart, above them, whole, still and lit.
 * Both are in index.css; reduced motion turns them off.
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

/** A slice: the piece lands, a beat of stillness, the strike, then the halves part and close */
export const SLICE_STRIKE_AT = BOARD_ANIMATION_MS + 150;
export const SLICE_STRIKE_MS = 140;
export const SLICE_SPLIT_AT = SLICE_STRIKE_AT + SLICE_STRIKE_MS;
/** Parting, holding and closing; must match sl-split in index.css */
export const SLICE_SPLIT_MS = 880;
export const SLICE_MS = SLICE_SPLIT_AT + SLICE_SPLIT_MS;

export interface Quake {
  kind: 'quake';
  /** Changes for every animation, so tiles restart it */
  id: number;
  /** Square it starts from, e.g. "e4" */
  origin: string;
  /** Flash color (any CSS color) */
  color: string;
}

export interface Slice {
  kind: 'slice';
  id: number;
  /** The move: the cut runs through the centers of these squares */
  from: string;
  to: string;
  /** Board seen from Black (the cut is drawn as displayed) */
  flipped: boolean;
  /** Squares of the pieces that moved: the squares are cut, the pieces stay whole, put and lit */
  keep: string[];
}

/** How far each side slides along the cut, and apart across it, in squares */
const SLICE_SLIDE = 0.2;
const SLICE_GAP = 0.05;

/** What the tiles animate */
export type TileFx = Quake | Slice;
/** A tile animation before it is started (the id is given then) */
export type TileFxSpec = Omit<Quake, 'id'> | Omit<Slice, 'id'>;

export const QuakeContext = createContext<TileFx | null>(null);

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
  const fx = useContext(QuakeContext);
  const tileStyle: CSSProperties = { backgroundColor: squareColor === 'black' ? DARK : LIGHT };
  let className = 'qk-tile';

  if (fx?.kind === 'slice') {
    const line = sliceLine(fx.from, fx.to, fx.flipped);
    const { col, row } = displayCell(square, fx.flipped);
    const parts = tileParts(line, col, row);
    const size = typeof style.width === 'number' ? style.width : 60;
    // The piece that moved isn't cut: its square is, but the piece stays whole, still and bright
    // above the parting sides
    const kept = fx.keep.includes(square);
    // Each side slides along the cut (forward on the normal's side) and a little away from it
    const motion = (side: 1 | -1) =>
      ({
        '--sl-split-at': `${SLICE_SPLIT_AT}ms`,
        '--sl-strike-at': `${SLICE_STRIKE_AT}ms`,
        '--sl-dx': `${(side * (line.along.x * SLICE_SLIDE + line.normal.x * SLICE_GAP) * size).toFixed(1)}px`,
        '--sl-dy': `${(side * (line.along.y * SLICE_SLIDE + line.normal.y * SLICE_GAP) * size).toFixed(1)}px`,
      }) as CSSProperties;

    if (parts.length === 1 && !kept) {
      Object.assign(tileStyle, motion(parts[0].side));
      className = 'qk-tile sl-sliced';
    } else {
      // The tile as separate layers: its pieces (two, clipped along the line, when the cut crosses
      // it), each with its own side's motion, and for a kept square the piece above them, still.
      // The sized box keeps the ref (react-chessboard measures it) and shows the gap.
      return (
        <div key={fx.id} className={kept ? 'qk-tile sl-kept' : 'qk-tile'}>
          <div ref={ref} style={{ ...style, position: 'relative', background: 'transparent' }}>
            {parts.map((part) => (
              <div
                key={part.side}
                className="sl-sliced"
                style={{
                  ...motion(part.side),
                  position: 'absolute',
                  inset: 0,
                  backgroundColor: tileStyle.backgroundColor,
                  clipPath: part.polygon
                    ? `polygon(${part.polygon.map((p) => `${p.x.toFixed(2)}% ${p.y.toFixed(2)}%`).join(', ')})`
                    : undefined,
                }}
              >
                <div style={style}>{kept ? null : children}</div>
              </div>
            ))}
            {kept && (
              <div style={{ ...style, position: 'absolute', inset: 0, background: 'transparent', boxShadow: 'none' }}>{children}</div>
            )}
          </div>
        </div>
      );
    }
  }

  const quake = fx?.kind === 'quake' ? fx : null;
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
    // key: a new animation remounts the tile, so it restarts
    <div key={fx?.id ?? 0} className={className} style={tileStyle}>
      <div ref={ref} style={style}>
        {children}
      </div>
    </div>
  );
});
