import { useEffect, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { useStableCallback } from '../hooks/useStableCallback';

/** Whether moving from `from` to `to` in `fen` is a legal pawn promotion (the piece is still to choose) */
export function isPromotion(fen: string, from: string, to: string): boolean {
  try {
    return new Chess(fen).moves({ square: from as Square, verbose: true }).some((move) => move.to === to && !!move.promotion);
  } catch {
    return false;
  }
}

/** The promoted piece from the board's choice ("wN" → "n"), a queen when it gives none */
export function promotionPiece(choice: string | undefined): string {
  const piece = choice?.[1]?.toLowerCase();
  return piece && 'qrbn'.includes(piece) ? piece : 'q';
}

const NEVER = () => false;

/**
 * The choice of the promoted piece on a board (react-chessboard's own dialog, opened by us): a pawn
 * moved to the last rank, by a drag or two taps, opens it instead of moving, and the move is made with
 * the piece chosen; a click beside it cancels the move, and so do a new position and `enabled` turning
 * false (a game that ended meanwhile, by time or resignation). `open` tells the
 * screen to take its own layers (arrows, move effects, badges) off the board meanwhile: the board's
 * dialog lives inside it and can't be raised above them. Spread `boardProps` on the Chessboard (stable
 * while the dialog doesn't change) and route the board's moves through `tryMove`.
 */
export function usePromotion(fen: string, move: (from: string, to: string, promotion?: string) => boolean, enabled = true) {
  const [pending, setPending] = useState<{ fen: string; from: string; to: Square } | null>(null);
  // A new position (a step through the game, the opponent's move) or the end of moving closes it: hidden
  // at once, and dropped, so coming back to that position doesn't open it again
  const open = pending && pending.fen === fen && enabled ? pending : null;
  useEffect(() => {
    if (pending && !open) setPending(null);
  }, [pending, open]);

  // No move is made yet when it opens: false, so the board puts the pawn back and nothing counts it as
  // a drop (the move made after the choice slides like any other)
  const tryMove = (from: string, to: string) => {
    if (!isPromotion(fen, from, to)) return move(from, to);
    setPending({ fen, from, to: to as Square });
    return false;
  };

  // The board calls it with the piece chosen, or with nothing when the dialog is clicked away. It
  // returns false so that the board doesn't move the piece itself: the screen's position does
  const onPromotionPieceSelect = useStableCallback((choice?: string) => {
    setPending(null);
    if (open && choice) move(open.from, open.to, promotionPiece(choice));
    return false;
  });

  return {
    tryMove,
    open: !!open,
    boardProps: {
      // Drops on the last rank come to onPieceDrop as any other move (tryMove opens the dialog)
      onPromotionCheck: NEVER,
      showPromotionDialog: !!open,
      promotionToSquare: open?.to ?? null,
      onPromotionPieceSelect,
    },
  };
}
