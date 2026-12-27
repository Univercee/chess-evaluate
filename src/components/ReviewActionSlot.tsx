import type { GameReview } from '../review/useGameReview';
import { reviewAction } from '../review/reviewAction';
import { ReviewProgress } from './ReviewOverlay';
import { t } from '../i18n';
import { goal } from '../analytics';

export interface ReviewActionProps {
  review: GameReview;
  /** Whether the review was started; it doesn't run by default */
  isRequested: boolean;
  onRequestChange: (requested: boolean) => void;
  /** The review is shown over the board (ReviewOverlay): the button here waits, disabled */
  isOverlayOpen: boolean;
  /** Show the review over the board (its progress or results) */
  onOpenOverlay: () => void;
}

/**
 * The review's button in the analysis sidebar, under Flip board: start the review, its progress with Stop while it runs with the
 * overlay closed, or show its results over the board. Always one of them, in the same height, so
 * nothing jumps when the review starts or ends.
 */
export function ReviewActionSlot({ review, isRequested, onRequestChange, isOverlayOpen, onOpenOverlay, className = '' }: ReviewActionProps & { className?: string }) {
  const action = reviewAction(review, isRequested, isOverlayOpen);
  const progress = review.total ? Math.round((review.evaluated / review.total) * 100) : 0;

  return (
    <div className={`h-8 flex items-center ${className}`}>
      {action.kind === 'start' && (
        <button
          onClick={() => {
            if (isRequested) {
              // After a failed review: back to the board's choice, which starts it again
              onRequestChange(false);
            } else {
              goal('review_start');
              onRequestChange(true);
            }
            onOpenOverlay();
          }}
          disabled={action.disabled}
          className="w-full h-full bg-steel-blue enabled:hover:bg-steel-blue-dark text-white rounded-md text-sm font-medium transition-colors disabled:opacity-40 disabled:cursor-default"
        >
          {t('review.start')}
        </button>
      )}
      {action.kind === 'progress' && <ReviewProgress progress={progress} onStop={() => onRequestChange(false)} className="w-full" />}
      {action.kind === 'results' && (
        <button
          onClick={onOpenOverlay}
          disabled={action.disabled}
          className="w-full h-full bg-gray-700 enabled:hover:bg-gray-600 text-white rounded-md text-sm font-medium transition-colors disabled:opacity-40 disabled:cursor-default"
        >
          {t('review.showResults')}
        </button>
      )}
    </div>
  );
}
