/**
 * Accuracy and an approximate game rating per side, from the win-% lost on each move.
 *
 * Both are calibrated on Chess.com's game review (40 sides of 20 rapid games, players rated
 * ~950-1530; Chess.com doesn't publish its formulas), with scripts/rating-calibration.mjs:
 * - move accuracy has the shape of the Lichess formula (https://lichess.org/page/accuracy),
 *   103.1668·e^(-k·loss) - 3.1668, with a steeper k (0.12 instead of 0.04354): Chess.com punishes
 *   errors much more;
 * - side accuracy is the plain mean of the move accuracies, leaving out each side's first
 *   OPENING_MOVES (Chess.com doesn't count book moves; our book class isn't used here, as the
 *   calibration was made without it). Off by
 *   ~4.5 points from Chess.com's (it was ~9 with the Lichess curve and the harmonic mean);
 * - game rating is linear in the accuracy, and with the player's rating (Chess.com / Lichess
 *   imports) also in that: RATING_PER_PERCENT per accuracy point plus PLAYER_WEIGHT of the
 *   rating, otherwise from the accuracy alone. Off by ~290 (~320 without the player's rating) on
 *   games left out of the fit; a single game is that noisy for Chess.com's own estimate too.
 *   Outside the calibrated ratings it is extrapolated.
 */

/** Fewer evaluated moves than this give no estimate */
const MIN_MOVES = 5;
/** Each side's first moves, left out of its accuracy (as Chess.com leaves out book moves) */
const OPENING_MOVES = 2;
/** How fast a move's accuracy falls with its win-% loss */
const ACCURACY_DECAY = 0.12;

export function moveAccuracy(loss: number): number {
  const accuracy = 103.1668 * Math.exp(-ACCURACY_DECAY * Math.max(0, loss)) - 3.1668;
  return Math.max(0, Math.min(100, accuracy));
}

/** Accuracy (0-100) of one side, from its moves in order, or null with too few evaluated moves */
export function sideAccuracy(losses: number[]): number | null {
  if (losses.length < MIN_MOVES) return null;
  const accuracies = losses.slice(OPENING_MOVES).map(moveAccuracy);
  return accuracies.reduce((sum, a) => sum + a, 0) / accuracies.length;
}

/** Game rating from the accuracy alone: RATING_BASE + RATING_PER_PERCENT × accuracy */
const RATING_PER_PERCENT = 56;
const RATING_BASE = -2950;
/** With the player's rating: that share of it, plus the accuracy's part */
const PLAYER_WEIGHT = 0.75;
const RATING_BASE_WITH_PLAYER = -3950;
const MIN_RATING = 100;
const MAX_RATING = 3200;

const roundRating = (rating: number) => Math.round(Math.max(MIN_RATING, Math.min(MAX_RATING, rating)) / 50) * 50;

/** Rating that the accuracy alone suggests */
export function estimateRating(accuracy: number): number {
  return roundRating(RATING_BASE + RATING_PER_PERCENT * accuracy);
}

/** Game rating: with the player's rating when known, otherwise from the accuracy alone */
export function gameRating(accuracy: number, playerRating?: number): number {
  if (!playerRating) return estimateRating(accuracy);
  return roundRating(RATING_BASE_WITH_PLAYER + RATING_PER_PERCENT * accuracy + PLAYER_WEIGHT * playerRating);
}

export interface SideSummary {
  accuracy: number | null;
  rating: number | null;
}

/**
 * Accuracy and game rating per side; `losses` is indexed by ply - 1. White plays even indexes, or
 * odd ones when the game starts with Black to move (`offset` 1). `ratings` are the players' ratings
 * when they should anchor the estimate (platform imports).
 */
export function summarizeSides(
  losses: (number | null)[],
  offset = 0,
  ratings: { w?: number; b?: number } = {}
): { w: SideSummary; b: SideSummary } {
  const summarize = (parity: number, rating?: number): SideSummary => {
    const side = losses.filter((loss, i): loss is number => (i + offset) % 2 === parity && loss !== null);
    const accuracy = sideAccuracy(side);
    return { accuracy, rating: accuracy === null ? null : gameRating(accuracy, rating) };
  };
  return { w: summarize(0, ratings.w), b: summarize(1, ratings.b) };
}
