import { createContext, forwardRef, ReactNode, useContext, useLayoutEffect, useRef } from 'react';
import { BOARD_ANIMATION_MS, IMPACT_HOP_MS, IMPACT_PUSH_MS, IMPACT_WAVE_AT } from './boardConfig';
import { landingHop, landingMs, wavePush } from '../fx/impact';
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
 *   and weaker the farther it is, and flashes in the quake's color as it jumps;
 * - a slice cuts the board along the move's line (through the centers of its start and end squares,
 *   src/fx/slice.ts): at the blade's strike (IaidoSlash) the board darkens, then the two sides slide
 *   apart along the cut, hold, close and brighten again. A tile the line crosses is shown as its two
 *   clipped pieces. The moved piece's square is cut too, but the piece itself is drawn apart, above
 *   them, whole, still and lit;
 * - an impact (a brilliant knight's prelude) moves only the pieces: the shockwave pushes each away
 *   from the knight as its ring passes (src/fx/impact.ts), and they hop when the knight lands.
 *
 * Kept cheap (iPhones): React doesn't touch the tiles for an animation. It starts when the piece has
 * landed (useMoveFx), and every tile is animated by Web Animations of transform and opacity only, so
 * the compositor runs it (remounting the tiles re-rendered and re-rasterized every piece at once). The
 * cut tiles' pieces are DOM clones, removed afterwards. No filters: darkening is opacity over the
 * dark board. Reduced motion plays none of it (resolveEffects).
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
/** One tile's jump and settle */
const TILE_MS = 700;
/** Farthest distance between two squares (a1-h8) */
const MAX_DISTANCE = Math.hypot(7, 7);

/** How long a quake lasts, from its start, including the wait for the moving piece */
export const QUAKE_MS = BOARD_ANIMATION_MS + Math.ceil(MAX_DISTANCE * STEP_MS) + TILE_MS;

/** A slice: the piece lands, a beat of stillness, the strike, then the halves part and close */
export const SLICE_STRIKE_AT = BOARD_ANIMATION_MS + 150;
export const SLICE_STRIKE_MS = 140;
export const SLICE_SPLIT_AT = SLICE_STRIKE_AT + SLICE_STRIKE_MS;
/** Parting, holding and closing */
export const SLICE_SPLIT_MS = 880;
export const SLICE_MS = SLICE_SPLIT_AT + SLICE_SPLIT_MS;
/** The tiles darken from the strike for this long, down to this opacity; must match ia-* in index.css */
const SLICE_DIM_MS = 1150;
const SLICE_DIM = 0.42;

export interface Quake {
  kind: 'quake';
  /** Changes for every animation */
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

/**
 * The knight's impact (a prelude, before the move: started at the showing): the shockwave pushes the
 * pieces away from the knight as its ring reaches them, and they hop when the knight lands. Only the
 * pieces move, not the squares.
 */
export interface Impact {
  kind: 'impact';
  id: number;
  /** The knight's move */
  from: string;
  to: string;
  flipped: boolean;
}

/** How far each side slides along the cut, and apart across it, in squares */
const SLICE_SLIDE = 0.2;
const SLICE_GAP = 0.05;

/** What the tiles animate */
export type TileFx = Quake | Slice | Impact;
/** A tile animation before it is started (the id is given then) */
export type TileFxSpec = Omit<Quake, 'id'> | Omit<Slice, 'id'> | Omit<Impact, 'id'>;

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

/** Jump, tilt, settle: damped oscillations as [offset, share of the lift, share of the tilt, scale] */
const QUAKE_STEPS = [
  [0, 0, 0, 1],
  [0.14, -1, 1, 1.05],
  [0.32, 0.45, -0.6, 0.99],
  [0.5, -0.25, 0.3, 1.01],
  [0.7, 0.1, -0.12, 1],
  [1, 0, 0, 1],
] as const;

/** Starts a tile's part in a quake; returns what stops and cleans it up */
function playQuake(tile: HTMLElement, fx: Quake, square: string, size: number): () => void {
  const [ox, oy] = coords(fx.origin);
  const [x, y] = coords(square);
  const distance = Math.hypot(x - ox, y - oy);
  const strength = 1 - distance / (MAX_DISTANCE + 2);
  const lift = size * 0.22 * strength;
  const tilt = 4 * strength * tiltSign(square);
  const timing = { duration: TILE_MS, delay: distance * STEP_MS, fill: 'backwards' } as const;

  const flash = document.createElement('div');
  flash.style.cssText = `position:absolute;inset:0;pointer-events:none;opacity:0;background:${fx.color}`;
  tile.appendChild(flash);
  tile.style.zIndex = '1';
  const animations = [
    tile.animate(
      QUAKE_STEPS.map(([offset, l, r, scale]) => ({
        offset,
        easing: 'ease-out',
        transform: `translateY(${(lift * l).toFixed(2)}px) rotate(${(tilt * r).toFixed(3)}deg) scale(${scale})`,
      })),
      timing
    ),
    flash.animate(
      [
        { opacity: 0, easing: 'ease-out' },
        { offset: 0.14, opacity: 0.6, easing: 'ease-out' },
        { opacity: 0 },
      ],
      timing
    ),
  ];
  return () => {
    animations.forEach((a) => a.cancel());
    flash.remove();
    tile.style.zIndex = '';
  };
}

/** Starts a tile's part in a slice; returns what stops and cleans it up */
function playSlice(tile: HTMLElement, fx: Slice, square: string, size: number): () => void {
  const line = sliceLine(fx.from, fx.to, fx.flipped);
  const { col, row } = displayCell(square, fx.flipped);
  const parts = tileParts(line, col, row);
  const kept = fx.keep.includes(square);
  const animations: Animation[] = [];
  const added: HTMLElement[] = [];

  // Each side slides along the cut (forward on the normal's side) and a little away from it.
  // Times are from the piece's landing, when the tiles' animation starts.
  const move = (el: HTMLElement, side: 1 | -1) => {
    const dx = side * (line.along.x * SLICE_SLIDE + line.normal.x * SLICE_GAP) * size;
    const dy = side * (line.along.y * SLICE_SLIDE + line.normal.y * SLICE_GAP) * size;
    const apart = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    animations.push(
      el.animate(
        [
          { transform: 'translate(0px, 0px)', easing: 'cubic-bezier(0.1, 0.9, 0.2, 1)' },
          { offset: 0.1, transform: apart },
          { offset: 0.62, transform: apart, easing: 'cubic-bezier(0.5, 0, 0.3, 1)' },
          { transform: 'translate(0px, 0px)' },
        ],
        { duration: SLICE_SPLIT_MS, delay: SLICE_SPLIT_AT - BOARD_ANIMATION_MS, fill: 'backwards' }
      ),
      el.animate(
        [
          { opacity: 1, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
          { offset: 0.08, opacity: SLICE_DIM },
          { offset: 0.62, opacity: SLICE_DIM, easing: 'ease-in-out' },
          { opacity: 1 },
        ],
        { duration: SLICE_DIM_MS, delay: SLICE_STRIKE_AT - BOARD_ANIMATION_MS, fill: 'backwards' }
      )
    );
  };
  const addClone = () => {
    const clone = tile.cloneNode(true) as HTMLElement;
    Object.assign(clone.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
    clone.setAttribute('aria-hidden', 'true');
    added.push(clone);
    return clone;
  };

  if (parts.length === 1 && !kept) {
    move(tile, parts[0].side);
  } else {
    // The tile as separate layers: its pieces (two, clipped along the line, when the cut crosses
    // it), and for a kept square its chess piece above them, still
    const halves = parts.map((part) => {
      const clone = addClone();
      if (kept) clone.querySelectorAll('[data-piece]').forEach((piece) => piece.remove());
      if (part.polygon) clone.style.clipPath = `polygon(${part.polygon.map((p) => `${p.x.toFixed(2)}% ${p.y.toFixed(2)}%`).join(', ')})`;
      return { clone, side: part.side };
    });
    if (kept) {
      const whole = addClone();
      whole.style.backgroundColor = 'transparent';
      (whole.firstElementChild as HTMLElement).style.background = 'transparent';
      tile.parentElement!.style.zIndex = '2';
    }
    tile.after(...added);
    // The tile itself only takes clicks meanwhile
    tile.style.opacity = '0';
    halves.forEach(({ clone, side }) => move(clone, side));
  }
  return () => {
    animations.forEach((a) => a.cancel());
    added.forEach((el) => el.remove());
    tile.style.opacity = '';
    if (tile.parentElement) tile.parentElement.style.zIndex = '';
  };
}

/** The image of a square's piece (not react-chessboard's element, whose transform is its slide) */
const pieceImage = (tile: HTMLElement) => tile.querySelector<HTMLElement | SVGElement>('[data-piece] > *');

/** Starts a square's part in the knight's impact; times are from the showing */
function playImpact(tile: HTMLElement, fx: Impact, square: string, size: number): () => void {
  const animations: Animation[] = [];
  const outer = tile.parentElement;
  // A moving piece is drawn over the squares around it
  const lift = () => outer && (outer.style.zIndex = '1');

  // The wave: pushed away from the knight, tipped back, then a small rebound and still
  const push = wavePush(fx.from, square, fx.flipped);
  const before = pieceImage(tile);
  if (push && before) {
    const d = size * 0.14 * push.strength;
    const tilt = 9 * push.strength * (push.x >= 0 ? 1 : -1);
    const at = (k: number, r: number) =>
      `translate(${(push.x * d * k).toFixed(1)}px, ${(push.y * d * k).toFixed(1)}px) rotate(${(tilt * r).toFixed(2)}deg)`;
    lift();
    animations.push(
      before.animate(
        [
          { transform: at(0, 0), easing: 'cubic-bezier(0.1, 0.8, 0.3, 1)' },
          { offset: 0.18, transform: at(1, 1), easing: 'ease-in-out' },
          { offset: 0.55, transform: at(-0.25, -0.35), easing: 'ease-in-out' },
          { offset: 0.8, transform: at(0.08, 0.1) },
          { transform: at(0, 0) },
        ],
        { duration: IMPACT_PUSH_MS, delay: IMPACT_WAVE_AT + push.delayMs }
      )
    );
  }

  // The landing (the knight dashes once the wave's pushes are over): the knight squashes a little, the
  // others hop, later and lower farther away. The position has changed by then, so the piece is looked
  // up at that moment
  const knightSquash = () => {
    const piece = pieceImage(tile);
    if (!piece) return;
    lift();
    const at = { transformOrigin: '50% 90%' };
    animations.push(
      piece.animate(
        [
          { ...at, transform: 'scale(1, 1)', easing: 'ease-out' },
          { ...at, offset: 0.3, transform: 'scale(1.1, 0.86)', easing: 'ease-in-out' },
          { ...at, offset: 0.65, transform: 'scale(0.97, 1.04)' },
          { ...at, transform: 'scale(1, 1)' },
        ],
        { duration: IMPACT_HOP_MS }
      )
    );
  };
  const pieceHop = () => {
    const piece = pieceImage(tile);
    if (!piece) return;
    lift();
    const hop = landingHop(fx.to, square);
    const h = size * 0.16 * hop.strength;
    animations.push(
      piece.animate(
        [
          { transform: 'translateY(0px)', easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)' },
          { offset: 0.35, transform: `translateY(${-h}px)`, easing: 'cubic-bezier(0.6, 0, 0.8, 0.4)' },
          { offset: 0.62, transform: 'translateY(0px)', easing: 'ease-out' },
          { offset: 0.8, transform: `translateY(${-h * 0.22}px)`, easing: 'ease-in' },
          { transform: 'translateY(0px)' },
        ],
        { duration: IMPACT_HOP_MS, delay: hop.delayMs }
      )
    );
  };
  const landing = setTimeout(square === fx.to ? knightSquash : pieceHop, landingMs(fx.from, fx.flipped));

  return () => {
    clearTimeout(landing);
    animations.forEach((a) => a.cancel());
    if (outer) outer.style.zIndex = '';
  };
}

/**
 * A square as a tile (react-chessboard customSquare). Keep this component stable (defined at module
 * level): the tiles' animation comes in through QuakeContext.
 */
export const QuakeSquare = forwardRef<HTMLDivElement, SquareProps>(function QuakeSquare(
  { children, square, squareColor, style },
  ref
) {
  const fx = useContext(QuakeContext);
  const tileRef = useRef<HTMLDivElement>(null);
  const size = typeof style.width === 'number' ? style.width : 60;

  useLayoutEffect(() => {
    const tile = tileRef.current;
    if (!fx || !tile?.animate) return;
    const stop =
      fx.kind === 'quake'
        ? playQuake(tile, fx, square, size)
        : fx.kind === 'slice'
          ? playSlice(tile, fx, square, size)
          : playImpact(tile, fx, square, size);
    tile.dataset.fx = fx.kind; // for the E2E tests
    return () => {
      stop();
      delete tile.dataset.fx;
    };
  }, [fx, square, size]);

  return (
    <div style={{ position: 'relative' }}>
      <div ref={tileRef} style={{ position: 'relative', backgroundColor: squareColor === 'black' ? DARK : LIGHT }}>
        <div ref={ref} style={style}>
          {children}
        </div>
      </div>
    </div>
  );
});
