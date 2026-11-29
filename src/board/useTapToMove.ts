import { CSSProperties, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { Square } from 'chess.js';
import { captureTargets, nextTap, tapTargets } from './tapMove';

/** Touch screens: a finger is the main (or another) pointer. Hybrid laptops count too. */
const COARSE = '(any-pointer: coarse)';

function subscribeCoarse(onChange: () => void) {
  const query = window.matchMedia?.(COARSE);
  query?.addEventListener('change', onChange);
  return () => query?.removeEventListener('change', onChange);
}
const isCoarse = () => window.matchMedia?.(COARSE).matches ?? false;

/** True on touch screens, where pieces also move in two taps */
export function useTouchScreen(): boolean {
  return useSyncExternalStore(subscribeCoarse, isCoarse, () => false);
}

/** The selected piece's square, and its targets: a dot, or a ring around a piece it can take */
// Images (not colors), so they stack over the move's tint (mergeSquareStyles)
const SELECTED: CSSProperties = { background: 'linear-gradient(rgba(92, 200, 255, 0.5), rgba(92, 200, 255, 0.5))' };
const TARGET: CSSProperties = { background: 'radial-gradient(circle, rgba(11, 15, 23, 0.32) 21%, transparent 23%)' };
const CAPTURE: CSSProperties = {
  background: 'radial-gradient(circle, transparent 57%, rgba(11, 15, 23, 0.32) 59%, rgba(11, 15, 23, 0.32) 70%, transparent 72%)',
};

/**
 * Two-tap moves for a board (touch screens; dragging keeps working): pass the shown position,
 * whether moving is allowed now, and the board's move handler (the same as onPieceDrop: returns
 * whether the move was made). Spread `onSquareClick` on the Chessboard and merge `squareStyles`
 * into its customSquareStyles (mergeSquareStyles). The selection clears whenever the position
 * changes (a move, navigation, a drag) or moving stops being allowed.
 */
export function useTapToMove(fen: string, enabled: boolean, onMove: (from: string, to: string) => boolean) {
  const touch = useTouchScreen();
  const active = touch && enabled;
  const [selected, setSelected] = useState<Square | null>(null);

  useEffect(() => setSelected(null), [fen, active]);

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
    const { selected: next, move } = nextTap(fen, selected, square);
    if (move && !onMove(move.from, move.to)) return setSelected(null);
    setSelected(next);
  };

  return { onSquareClick: active ? onSquareClick : undefined, squareStyles };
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
