import { CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Square } from 'chess.js';
import { canDragPiece, captureTargets, movableSquares, nearestTarget, nextTap, tapTargets } from './tapMove';
import { lastTouch, squareBoxes, trackTouches } from './touchPoint';

/** The selected piece's square, and its targets: a dot, or a ring around a piece it can take */
// Images (not colors), so they stack over the move's tint (mergeSquareStyles)
const SELECTED: CSSProperties = { background: 'linear-gradient(rgba(92, 200, 255, 0.5), rgba(92, 200, 255, 0.5))' };
const TARGET: CSSProperties = { background: 'radial-gradient(circle, rgba(11, 15, 23, 0.32) 21%, transparent 23%)' };
const CAPTURE: CSSProperties = {
  background: 'radial-gradient(circle, transparent 57%, rgba(11, 15, 23, 0.32) 59%, rgba(11, 15, 23, 0.32) 70%, transparent 72%)',
};

/**
 * Two-tap moves for a board, by finger or mouse (dragging keeps working), and the marks on the squares
 * the selected or dragged piece can move to. Pass the shown position, whether moving is allowed now,
 * and the board's move handler (returns whether the move was made). Give the Chessboard `onSquareClick`,
 * `onPieceDragBegin`, `onPieceDragEnd` and `isDraggablePiece`, let its onPieceDrop call `onPieceDrop`
 * (it calls the move handler), and merge `squareStyles` into its customSquareStyles (mergeSquareStyles).
 * The selection clears whenever the position changes (a move, navigation), a piece is dropped on
 * another square, or moving stops being allowed.
 *
 * On touch screens react-chessboard's touch backend turns the slightest drift of the finger into a
 * drag (iOS Safari reports every pixel), and that drag cancels the tap's click. So a drag dropped back
 * on its own square (the board calls no onPieceDrop then) counts as a tap on the piece: it stays selected, or is
 * deselected if it was already; and only the side to move's pieces can be dragged, so tapping an
 * opponent's piece to take it is never swallowed.
 *
 * A finger is less precise than a mouse: a tap or drop by a finger on a square where it can't act (an
 * empty square, a piece that can't move) goes to the nearest square where it can within half a square
 * (a target, the selected or dragged piece, another piece to select), see nearestTarget.
 */
export function useTapToMove(fen: string, active: boolean, onMove: (from: string, to: string) => boolean) {
  // Kept with its position: after a move the old selection is gone in the same render
  const [selection, setSelection] = useState<{ fen: string; square: Square } | null>(null);
  const selected = active && selection?.fen === fen ? selection.square : null;
  const select = (square: Square | null) => setSelection(square ? { fen, square } : null);
  // The dragged piece's square, what was selected before the drag, and whether it was dropped elsewhere
  const drag = useRef<{ square: Square; before: Square | null; dropped: boolean } | null>(null);

  useEffect(() => setSelection(null), [active]);
  useEffect(trackTouches, []);

  /**
   * For a finger: the square it meant, when `square` isn't one of `actionable` but one of them is
   * within reach of the point it touched; otherwise `square` itself
   */
  const meant = (square: Square, actionable: Square[]): Square => {
    const touch = lastTouch();
    if (!touch || actionable.includes(square)) return square;
    return nearestTarget(touch.x, touch.y, squareBoxes(touch.x, touch.y, actionable)) ?? square;
  };

  const squareStyles = useMemo(() => {
    if (!active || !selected) return {};
    const targets = tapTargets(fen, selected);
    const captures = captureTargets(fen, selected, targets);
    const styles: Record<string, CSSProperties> = { [selected]: SELECTED };
    for (const target of targets) styles[target] = captures.has(target) ? CAPTURE : TARGET;
    return styles;
  }, [active, selected, fen]);

  const onSquareClick = (square: Square) => {
    if (!active) return;
    // With a piece selected: its targets, itself and the other pieces that can move
    const tapped = selected ? meant(square, [...tapTargets(fen, selected), ...movableSquares(fen)]) : square;
    const { selected: next, move } = nextTap(fen, selected, tapped);
    if (move && !onMove(move.from, move.to)) return select(null);
    select(next);
  };

  // A dragged piece shows its targets too
  const onPieceDragBegin = (_piece: string, square: Square) => {
    if (!active) return;
    drag.current = { square, before: selected, dropped: false };
    select(tapTargets(fen, square).length > 0 ? square : null);
  };
  const onPieceDrop = (from: string, to: string) => {
    // A finger that drifted off the piece (onto a square it can't go to) taps it, rather than reaching
    // a target next to that square
    const target = meant(to as Square, [from as Square, ...tapTargets(fen, from as Square)]);
    if (target === from) return false;
    if (drag.current) drag.current.dropped = true;
    return onMove(from, target);
  };
  // Dropped back on its square: as a tap on the piece would end
  const onPieceDragEnd = () => {
    const dragged = drag.current;
    drag.current = null;
    select(dragged && !dragged.dropped ? nextTap(fen, dragged.before, dragged.square).selected : null);
  };

  // A new function with the position, so the board re-reads it
  const isDraggablePiece = useCallback(
    ({ piece }: { piece: string }) => active && canDragPiece(fen, piece),
    [active, fen]
  );

  return { onSquareClick, onPieceDrop, onPieceDragBegin, onPieceDragEnd, isDraggablePiece, squareStyles };
}

/**
 * Square styles of several layers (the move's effects, then the selection), merged per square:
 * backgrounds stack, a later layer's on top (the selection's dots over the move's tint); other
 * properties of a later layer win
 */
export function mergeSquareStyles(...layers: Record<string, CSSProperties>[]): Record<string, CSSProperties> {
  const merged: Record<string, CSSProperties> = {};
  for (const layer of layers) {
    for (const [square, style] of Object.entries(layer)) {
      const below = merged[square]?.background;
      const background = style.background && below ? `${style.background}, ${below}` : (style.background ?? below);
      merged[square] = { ...merged[square], ...style, ...(background === undefined ? {} : { background }) };
    }
  }
  return merged;
}
