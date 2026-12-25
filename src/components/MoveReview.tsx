import { memo, useMemo } from 'react';
import { GameReview } from '../review/useGameReview';
import { EvalGraph } from './EvalGraph';

interface MoveReviewProps {
  review: GameReview;
  /** Game moves (SAN) */
  moves: string[];
  /** Current game move index (number of game moves played on the board) */
  currentMoveIndex: number;
  /** Go to the position after the given game move (1-based ply) */
  onJump: (ply: number) => void;
  /** The evaluation graph from Black's side */
  flipped?: boolean;
}

/**
 * The review under the move navigation (shown with the move list collapsed too): the evaluation graph
 * (empty until the game is reviewed). The shown move's class and the button that starts the review or
 * shows its results are with Shade (MoveCommentary).
 */
export const MoveReview = memo(function MoveReview({
  review,
  moves,
  currentMoveIndex,
  onJump,
  flipped = false,
}: MoveReviewProps) {
  // Not reviewed yet: an empty graph over the game's length, which already jumps to a move
  const emptyWin = useMemo(() => new Array<null>(moves.length + 1).fill(null), [moves.length]);
  const whiteWin = review.total > 0 ? review.whiteWin : emptyWin;

  return (
    <div className="mt-2">
      <EvalGraph
        whiteWin={whiteWin}
        classes={review.classes}
        currentMoveIndex={currentMoveIndex}
        onJump={onJump}
        flipped={flipped}
      />
    </div>
  );
});
