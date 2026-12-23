import { memo, useEffect } from 'react';
import { X } from 'lucide-react';
import { GameReview } from '../review/useGameReview';
import { MoveClass } from '../review/classify';
import { summarizeSides } from '../review/accuracy';
import { MOVE_CLASS_META, MOVE_CLASS_ORDER, MoveClassBadge, moveClassTextColor } from './MoveClassBadge';
import { t, useLanguage } from '../i18n';
import { goal } from '../analytics';
import { colorAt, startInfo } from '../startPosition';

interface ReviewOverlayProps {
  review: GameReview;
  /** Players' platform ratings: the game rating is anchored on them (otherwise estimated from accuracy) */
  ratings?: { w?: number; b?: number };
  /** Starting position when it isn't the standard one */
  startFen?: string;
  /** Whether the review was started; it doesn't run by default */
  isRequested: boolean;
  onRequestChange: (requested: boolean) => void;
  /** Current game move index (number of game moves played on the board) */
  currentMoveIndex: number;
  /** Go to the position after the given game move (1-based ply); the parent closes the overlay */
  onJump: (ply: number) => void;
  onClose: () => void;
}

/** Whether every position of the game has been evaluated (accuracy and rating can be shown) */
export function isReviewComplete(review: GameReview) {
  return !review.isRunning && review.total > 0 && review.evaluated === review.total;
}

/**
 * The game review over the analysis board, shown after a game is imported: the choice to review the
 * game or go on without, then its progress, then the results (accuracy, game rating and the count of
 * each move class per side). A game reviewed before opens on its results.
 * Clicking a count jumps to that side's next move of that class (wrapping around).
 */
export const ReviewOverlay = memo(function ReviewOverlay({
  review,
  ratings,
  startFen,
  isRequested,
  onRequestChange,
  currentMoveIndex,
  onJump,
  onClose,
}: ReviewOverlayProps) {
  // Memoized, so it follows the language itself
  useLanguage();

  // Escape goes to the board, as the close button does
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const start = startInfo(startFen);
  const isComplete = isReviewComplete(review);
  const progress = review.total ? Math.round((review.evaluated / review.total) * 100) : 0;

  return (
    // Over the board and its effects (badges z-10), under the sticky header (z-30). Not rounded: the
    // corner squares would show past its rounded corners
    <div className="absolute inset-0 z-20 flex items-center justify-center p-2 sm:p-4 bg-gray-900/75">
      <section
        aria-labelledby="review-overlay-title"
        // The title and the way back stay in view; on a phone's board the results scroll between them
        className="w-full max-w-sm max-h-full flex flex-col bg-gray-800 rounded-lg p-2.5 sm:p-4 shadow-2xl ring-1 ring-gray-700"
      >
        <div className="shrink-0 flex items-center gap-2 mb-2">
          <h2 id="review-overlay-title" className="flex-1 min-w-0 truncate font-display text-base sm:text-lg text-gray-100">
            {t('review.title')}
          </h2>
          <button
            onClick={onClose}
            aria-label={t('review.close')}
            title={t('review.close')}
            className="shrink-0 p-1 -m-1 rounded text-gray-400 hover:text-white hover:bg-gray-700 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="min-h-0 overflow-y-auto scrollbar-thin">
          {!isRequested && (
            <>
              <p className="text-sm text-gray-400 mb-3">{t('review.hint')}</p>
              <div className="flex flex-col gap-2">
                <button
                  onClick={() => {
                    goal('review_start');
                    onRequestChange(true);
                  }}
                  className="w-full py-2 bg-steel-blue hover:bg-steel-blue-dark text-white rounded-md font-medium transition-colors"
                >
                  {t('review.start')}
                </button>
                <button
                  onClick={onClose}
                  className="w-full py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-md font-medium transition-colors"
                >
                  {t('review.skip')}
                </button>
              </div>
            </>
          )}

          {isRequested && review.error && <p className="text-sm text-red-400 mb-3">{t('review.failed')}</p>}

          {isRequested && review.isRunning && (
            <ReviewProgress progress={progress} onStop={() => onRequestChange(false)} className="mb-1" />
          )}

          {isRequested && isComplete && (
            <ReviewResults review={review} ratings={ratings} start={start} currentMoveIndex={currentMoveIndex} onJump={onJump} />
          )}
        </div>

        {isRequested && (isComplete || (review.error && !review.isRunning)) && (
          <button
            onClick={onClose}
            className="shrink-0 w-full mt-2 sm:mt-3 py-1.5 sm:py-2 bg-steel-blue hover:bg-steel-blue-dark text-white rounded-md font-medium transition-colors"
          >
            {t('review.toBoard')}
          </button>
        )}
      </section>
    </div>
  );
});

/** The review's progress bar with its percentage and a Stop button */
export function ReviewProgress({ progress, onStop, className = '' }: { progress: number; onStop: () => void; className?: string }) {
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <div
        className="flex-1 h-1.5 bg-gray-900 rounded-full overflow-hidden"
        role="progressbar"
        aria-valuenow={progress}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={t('review.analyzing')}
      >
        <div className="h-full bg-glow transition-[width]" style={{ width: `${progress}%` }} />
      </div>
      <span className="shrink-0 w-9 text-right text-xs font-mono text-gray-400">{progress}%</span>
      <button
        onClick={onStop}
        className="shrink-0 px-2 py-0.5 text-xs text-gray-300 hover:text-white bg-gray-700 hover:bg-gray-600 rounded transition-colors"
      >
        {t('review.stop')}
      </button>
    </div>
  );
}

interface ReviewResultsProps {
  review: GameReview;
  ratings?: { w?: number; b?: number };
  start: ReturnType<typeof startInfo>;
  currentMoveIndex: number;
  onJump: (ply: number) => void;
}

/** Accuracy, game rating and the count of each move class per side */
function ReviewResults({ review, ratings, start, currentMoveIndex, onJump }: ReviewResultsProps) {
  // Plies (1-based) per class and side
  const plies: Record<MoveClass, { w: number[]; b: number[] }> = Object.fromEntries(
    MOVE_CLASS_ORDER.map((c) => [c, { w: [], b: [] }])
  ) as any;
  review.classes.forEach((moveClass, i) => {
    if (moveClass) plies[moveClass][colorAt(i, start)].push(i + 1);
  });

  const jumpToNext = (list: number[]) => {
    const next = list.find((ply) => ply > currentMoveIndex) ?? list[0];
    if (next !== undefined) onJump(next);
  };

  const sides = summarizeSides(review.losses, start.offset, ratings);
  const isRatingAnchored = ratings?.w !== undefined || ratings?.b !== undefined;

  const countButton = (list: number[], moveClass: MoveClass) => (
    <button
      onClick={() => jumpToNext(list)}
      disabled={list.length === 0}
      className="w-10 text-center rounded font-mono tabular-nums transition-colors enabled:hover:bg-gray-700 disabled:text-gray-600 disabled:cursor-default"
      style={list.length ? { color: moveClassTextColor(moveClass) } : undefined}
    >
      {list.length}
    </button>
  );

  return (
    <div className="bg-gray-900 rounded-md py-1 text-xs sm:text-sm">
      <div className="flex items-center gap-2 px-2 pb-1 text-xs text-gray-500">
        <span className="flex-1" />
        <span className="w-10 text-center">{t('player.white')}</span>
        <span className="w-10 text-center">{t('player.black')}</span>
      </div>
      <div className="flex items-center gap-2 px-2 h-5 sm:h-6">
        <span className="flex-1 min-w-0 truncate text-gray-200">{t('review.accuracy')}</span>
        {(['w', 'b'] as const).map((side) => (
          <span key={side} className="w-10 text-center font-display font-semibold tabular-nums text-gray-100">
            {sides[side].accuracy === null ? '—' : sides[side].accuracy!.toFixed(1)}
          </span>
        ))}
      </div>
      <div className="flex items-center gap-2 px-2 h-5 sm:h-6 mb-1" title={t(isRatingAnchored ? 'review.ratingHintRated' : 'review.ratingHint')}>
        <span className="flex-1 min-w-0 truncate text-gray-200">{t('review.rating')}</span>
        {(['w', 'b'] as const).map((side) => (
          <span key={side} className="w-10 text-center font-display font-semibold tabular-nums text-gray-100">
            {sides[side].rating ?? '—'}
          </span>
        ))}
      </div>
      {MOVE_CLASS_ORDER.map((moveClass) => (
        <div key={moveClass} className="flex items-center gap-2 px-2 h-5 sm:h-6">
          <MoveClassBadge moveClass={moveClass} size={16} />
          <span className="flex-1 min-w-0 truncate text-gray-200">{t(MOVE_CLASS_META[moveClass].label)}</span>
          {countButton(plies[moveClass].w, moveClass)}
          {countButton(plies[moveClass].b, moveClass)}
        </div>
      ))}
    </div>
  );
}
