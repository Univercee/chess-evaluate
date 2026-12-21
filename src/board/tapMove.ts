import { Chess, Square } from 'chess.js';

/**
 * Moves in two taps or clicks: tap a piece of the side to move to select it, then tap one of
 * its target squares. Pure: the state is the selected square, and each tap gives the next state and
 * maybe a move (useTapToMove applies it). Rules come from chess.js on the shown position.
 */

export interface TapResult {
  /** The square selected after this tap (null: nothing selected) */
  selected: Square | null;
  /** A move to make, when the tap was on a target of the selected piece */
  move?: { from: Square; to: Square };
}

function chessAt(fen: string): Chess | null {
  try {
    return new Chess(fen);
  } catch {
    return null;
  }
}

/** Squares the piece on `square` can move to (none unless it belongs to the side to move) */
export function tapTargets(fen: string, square: Square): Square[] {
  const chess = chessAt(fen);
  if (!chess) return [];
  const piece = chess.get(square);
  if (!piece || piece.color !== chess.turn()) return [];
  // A promotion appears once per piece (four entries in chess.js); auto-queen picks one
  return [...new Set(chess.moves({ square, verbose: true }).map((m) => m.to as Square))];
}

/** Squares of the side to move's pieces that have a move */
export function movableSquares(fen: string): Square[] {
  const chess = chessAt(fen);
  if (!chess) return [];
  return [...new Set(chess.moves({ verbose: true }).map((m) => m.from as Square))];
}

/** Squares among `targets` where the move captures (a piece there, or en passant) */
export function captureTargets(fen: string, from: Square, targets: Square[]): Set<Square> {
  const chess = chessAt(fen);
  if (!chess) return new Set();
  const captures = chess.moves({ square: from, verbose: true }).filter((m) => m.captured).map((m) => m.to as Square);
  return new Set(targets.filter((t) => captures.includes(t)));
}

/**
 * Whether a piece (`wN`, `bP`) may be dragged in this position: only the side to move's. The board's
 * touch backend starts a drag on the slightest move of the finger, and a drag swallows the tap's
 * click: an opponent's piece that could be dragged made tapping it to take it fail.
 */
export function canDragPiece(fen: string, piece: string): boolean {
  return piece[0] === fen.split(' ')[1];
}

export function nextTap(fen: string, selected: Square | null, square: Square): TapResult {
  if (selected && selected !== square && tapTargets(fen, selected).includes(square)) {
    return { selected: null, move: { from: selected, to: square } };
  }
  // The same piece again deselects it; another piece of the side to move is selected instead;
  // anything else clears the selection
  if (square === selected) return { selected: null };
  return { selected: tapTargets(fen, square).length > 0 ? square : null };
}

/** A square's box on the screen */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** How far past its own square a target reaches, in squares */
export const TOUCH_REACH = 0.5;

const distanceToBox = (x: number, y: number, box: Box) =>
  Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));

/**
 * The square a finger at (x, y) means among `targets` (the squares a tap or drop can act on there),
 * for a finger that missed them all: each target's box grows by `reach` (a share of its size) into the
 * squares around it, and a point in the grown boxes of two targets goes to the nearer one, so they
 * never overlap. A tie, or no target within reach: null.
 */
export function nearestTarget(x: number, y: number, targets: Map<Square, Box>, reach = TOUCH_REACH): Square | null {
  const near = [...targets]
    .map(([square, box]) => ({ square, distance: distanceToBox(x, y, box), reach: reach * (box.right - box.left) }))
    .filter((target) => target.distance <= target.reach)
    .sort((a, b) => a.distance - b.distance);
  if (near.length === 0) return null;
  // Half a pixel apart counts as the same distance: the boundary between two targets belongs to neither
  return near.length > 1 && near[1].distance - near[0].distance < 0.5 ? null : near[0].square;
}
