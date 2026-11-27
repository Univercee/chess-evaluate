/**
 * Accuracy and an approximate game rating per side, from the win-% lost on each move.
 *
 * - Move accuracy uses the formula Lichess publishes for its accuracy metric
 *   (https://lichess.org/page/accuracy): 103.1668·e^(-0.04354·loss) - 3.1669.
 * - Side accuracy is our own simplification: the mean of the arithmetic and harmonic means of the
 *   move accuracies (the harmonic mean weighs blunders heavily).
 * - Game rating (our own scheme; Chess.com doesn't publish its "game rating" formula):
 *   - without the player's rating (pasted PGN/FEN, games from the Play tab): accuracy → rating by
 *     RATING_TABLE;
 *   - with it (Chess.com / Lichess imports): the player's rating, moved by POINTS_PER_PERCENT for
 *     every accuracy point above or below what the table expects at that rating, at most
 *     MAX_ADJUSTMENT either way.
 *   RATING_TABLE was calibrated on real games (players rated ~950-1500 average ~85% accuracy with
 *   the review's search); above ~1500 its points are extrapolated. A single game is noisy
 *   (±300-400), which is why a known rating is used as the anchor.
 */

/** Fewer evaluated moves than this give no estimate */
const MIN_MOVES = 5;

export function moveAccuracy(loss: number): number {
  const accuracy = 103.1668 * Math.exp(-0.04354 * Math.max(0, loss)) - 3.1669;
  return Math.max(0, Math.min(100, accuracy));
}

/** Accuracy (0-100) of one side, or null with too few evaluated moves */
export function sideAccuracy(losses: number[]): number | null {
  if (losses.length < MIN_MOVES) return null;
  const accuracies = losses.map(moveAccuracy);
  const mean = accuracies.reduce((sum, a) => sum + a, 0) / accuracies.length;
  // A move with 0 % accuracy would make the harmonic mean 0; count it as 1 %
  const harmonic = accuracies.length / accuracies.reduce((sum, a) => sum + 1 / Math.max(1, a), 0);
  return (mean + harmonic) / 2;
}

/** Accuracy → rating anchors, interpolated linearly (extrapolated past the ends) */
const RATING_TABLE: [accuracy: number, rating: number][] = [
  [50, 300],
  [60, 500],
  [70, 700],
  [80, 1000],
  [85, 1250],
  [90, 1550],
  [95, 2000],
  [98, 2500],
];
const MIN_RATING = 100;
const MAX_RATING = 3200;
/** With a known rating: Elo per accuracy point above / below the expected accuracy */
const POINTS_PER_PERCENT = 25;
const MAX_ADJUSTMENT = 400;

/** Piecewise-linear y(x) through `points` (sorted by x), continuing the end segments' slope */
function interpolate(points: [number, number][], x: number): number {
  // Segment containing x: the first point at or past it (the last segment past the end, the first before the start)
  const found = points.findIndex(([px]) => px >= x);
  const i = found === -1 ? points.length - 1 : Math.max(found, 1);
  const [x0, y0] = points[i - 1];
  const [x1, y1] = points[i];
  return y0 + ((x - x0) * (y1 - y0)) / (x1 - x0);
}

const roundRating = (rating: number) => Math.round(Math.max(MIN_RATING, Math.min(MAX_RATING, rating)) / 50) * 50;

/** Rating that the accuracy alone suggests */
export function estimateRating(accuracy: number): number {
  return roundRating(interpolate(RATING_TABLE, accuracy));
}

/** Accuracy the table expects at a rating */
export function expectedAccuracy(rating: number): number {
  const inverse = RATING_TABLE.map(([accuracy, r]) => [r, accuracy] as [number, number]);
  return Math.max(0, Math.min(100, interpolate(inverse, rating)));
}

/** Game rating: from the player's rating when known, otherwise from the accuracy alone */
export function gameRating(accuracy: number, playerRating?: number): number {
  if (!playerRating) return estimateRating(accuracy);
  const adjustment = POINTS_PER_PERCENT * (accuracy - expectedAccuracy(playerRating));
  return roundRating(playerRating + Math.max(-MAX_ADJUSTMENT, Math.min(MAX_ADJUSTMENT, adjustment)));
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
