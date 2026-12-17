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
