import type { GameReview } from './useGameReview';

/** Whether the review has its results: every position evaluated and the server's review in */
export function isReviewComplete(review: Pick<GameReview, 'isRunning' | 'total' | 'evaluated'> & { error?: boolean }) {
  return !review.isRunning && !review.error && review.total > 0 && review.evaluated === review.total;
}

/**
 * What the review's slot under the move navigation shows. It always shows one of these, in the same
 * height, so the panel never jumps:
 * - `start`: Start game review (again, after a failed review: it goes back to the board's choice);
 * - `progress`: the progress with Stop;
 * - `results`: Show review results.
 * `disabled`: the review's window is over the board, which holds the same action.
 */
export type ReviewAction = { kind: 'start' | 'results'; disabled: boolean } | { kind: 'progress' };

export function reviewAction(
  review: Pick<GameReview, 'isRunning' | 'total' | 'evaluated' | 'error'>,
  isRequested: boolean,
  isOverlayOpen: boolean
): ReviewAction {
  if (isRequested && isReviewComplete(review)) return { kind: 'results', disabled: isOverlayOpen };
  // Not started, or failed: start it (from the board's choice)
  if (!isRequested || (review.error && !review.isRunning)) return { kind: 'start', disabled: isOverlayOpen };
  // Running (or about to): its progress is on the board while the window is open, the button stays here
  return isOverlayOpen ? { kind: 'start', disabled: true } : { kind: 'progress' };
}
