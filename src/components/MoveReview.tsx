import { memo, useMemo } from 'react';
import { GameReview } from '../review/useGameReview';
import { ERROR_CLASSES, MOVE_CLASS_META, MoveClassBadge, moveClassTextColor } from './MoveClassBadge';
import { EvalGraph } from './EvalGraph';
import { isReviewComplete, ReviewProgress } from './ReviewOverlay';
import { t, useLanguage } from '../i18n';
import { goal } from '../analytics';
import { moveNumberLabel, startInfo } from '../startPosition';

interface MoveReviewProps {
  review: GameReview;
  /** Whether the review was started; it doesn't run by default */
  isRequested: boolean;
  onRequestChange: (requested: boolean) => void;
  /** The review is shown over the board (ReviewOverlay): its buttons aren't repeated here */
  isOverlayOpen: boolean;
  /** Show the review over the board (its progress or results) */
  onOpenOverlay: () => void;
  /** Game moves (SAN) */
  moves: string[];
  /** Starting position when it isn't the standard one */
  startFen?: string;
  /** Current game move index (number of game moves played on the board) */
  currentMoveIndex: number;
  /** Go to the position after the given game move (1-based ply) */
  onJump: (ply: number) => void;
  /** The evaluation graph from Black's side */
  flipped?: boolean;
}

/**
 * The review under the move navigation (shown with the move list collapsed too): the current move
 * with its class, the evaluation graph (empty until the game is reviewed), and a button that starts
 * the review or shows its results over the board (ReviewOverlay).
 */
export const MoveReview = memo(function MoveReview({
  review,
  isRequested,
  onRequestChange,
  isOverlayOpen,
  onOpenOverlay,
  moves,
  startFen,
  currentMoveIndex,
  onJump,
  flipped = false,
}: MoveReviewProps) {
  // Memoized, so it follows the language itself
  useLanguage();

  const start = startInfo(startFen);
  const isComplete = isReviewComplete(review);
  // Not reviewed yet: an empty graph over the game's length, which already jumps to a move
  const emptyWin = useMemo(() => new Array<null>(moves.length + 1).fill(null), [moves.length]);
  const whiteWin = review.total > 0 ? review.whiteWin : emptyWin;

  // The move on the board: its class and, for errors, the engine's best move instead
  const currentClass = currentMoveIndex > 0 ? review.classes[currentMoveIndex - 1] : null;
  const currentBest = currentMoveIndex > 0 ? review.bestMoves[currentMoveIndex - 1] : null;
  const moveNumber = currentMoveIndex > 0 ? moveNumberLabel(currentMoveIndex - 1, start) : '';

  const progress = review.total ? Math.round((review.evaluated / review.total) * 100) : 0;

  return (
    <div className="mt-2">
      {/* The move on the board, right under the navigation buttons; the row keeps its height at the
          start and for a move without a class, so nothing below jumps while stepping */}
      <div className="flex items-center gap-2 h-6 px-1 text-sm min-w-0">
        {currentMoveIndex === 0 ? (
          <span className="truncate text-gray-400">{t('nav.startPosition')}</span>
        ) : (
          <>
            {currentClass && <MoveClassBadge moveClass={currentClass} size={18} animated />}
            <span className="text-gray-100 font-semibold shrink-0">
              {moveNumber} {moves[currentMoveIndex - 1]}
            </span>
            {currentClass && (
              <span className="truncate" style={{ color: moveClassTextColor(currentClass) }}>
                {t(MOVE_CLASS_META[currentClass].label)}
              </span>
            )}
            {currentBest && currentClass && ERROR_CLASSES.includes(currentClass) && (
              <span className="ml-auto shrink-0 text-gray-400">
                {t('review.bestWas')} <span className="text-green-400 font-semibold">{currentBest.san}</span>
              </span>
            )}
          </>
        )}
      </div>

      <EvalGraph
        whiteWin={whiteWin}
        classes={review.classes}
        currentMoveIndex={currentMoveIndex}
        onJump={onJump}
        flipped={flipped}
        className="mt-1"
      />

      {review.error && <p className="mt-2 px-1 text-sm text-red-400">{t('review.failed')}</p>}

      {/* While the board asks whether to review, it stays here, disabled: the board's own one starts it */}
      {!isRequested && (
        <button
          onClick={() => {
            goal('review_start');
            onRequestChange(true);
            onOpenOverlay();
          }}
          disabled={isOverlayOpen}
          className="mt-2 w-full py-2 bg-steel-blue enabled:hover:bg-steel-blue-dark text-on-accent rounded-md font-medium transition-colors disabled:opacity-40 disabled:cursor-default"
        >
          {t('review.start')}
        </button>
      )}
      {!isOverlayOpen && isRequested && review.isRunning && (
        <ReviewProgress progress={progress} onStop={() => onRequestChange(false)} className="mt-2" />
      )}
      {/* Stays while the results are on the board, disabled there */}
      {isRequested && isComplete && (
        <button
          onClick={onOpenOverlay}
          disabled={isOverlayOpen}
          className="mt-2 w-full py-2 bg-gray-700 enabled:hover:bg-gray-600 text-white rounded-md font-medium transition-colors disabled:opacity-40 disabled:cursor-default"
        >
          {t('review.showResults')}
        </button>
      )}
    </div>
  );
});
