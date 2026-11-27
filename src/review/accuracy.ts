/**
 * Accuracy and an approximate game rating per side, from the win-% lost on each move.
 *
 * - Move accuracy uses the formula Lichess publishes for its accuracy metric
 *   (https://lichess.org/page/accuracy): 103.1668·e^(-0.04354·loss) - 3.1669.
 * - Side accuracy is our own simplification: the mean of the arithmetic and harmonic means of the
 *   move accuracies (the harmonic mean weighs blunders heavily).
 * - The rating table is our own rough calibration: Chess.com doesn't publish its "game rating"
 *   formula, so the estimate is approximate.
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

/** Accuracy → rating anchors, interpolated linearly */
const RATING_TABLE: [accuracy: number, rating: number][] = [
  [40, 300],
  [55, 700],
  [65, 1000],
  [75, 1400],
  [82, 1800],
  [88, 2150],
  [93, 2500],
  [97, 2800],
  [99, 3000],
];
const MIN_RATING = 100;
const MAX_RATING = 3200;

export function estimateRating(accuracy: number): number {
  let rating: number;
  const first = RATING_TABLE[0];
  const last = RATING_TABLE[RATING_TABLE.length - 1];
  if (accuracy <= first[0]) {
    // Below the table: keep the first segment's slope
    const [a1, r1] = RATING_TABLE[1];
    rating = first[1] - ((first[0] - accuracy) * (r1 - first[1])) / (a1 - first[0]);
  } else if (accuracy >= last[0]) {
    const [a0, r0] = RATING_TABLE[RATING_TABLE.length - 2];
    rating = last[1] + ((accuracy - last[0]) * (last[1] - r0)) / (last[0] - a0);
  } else {
    const i = RATING_TABLE.findIndex(([a]) => a >= accuracy);
    const [a0, r0] = RATING_TABLE[i - 1];
    const [a1, r1] = RATING_TABLE[i];
    rating = r0 + ((accuracy - a0) * (r1 - r0)) / (a1 - a0);
  }
  return Math.round(Math.max(MIN_RATING, Math.min(MAX_RATING, rating)) / 50) * 50;
}

export interface SideSummary {
  accuracy: number | null;
  rating: number | null;
}

/**
 * Accuracy and rating per side; `losses` is indexed by ply - 1. White plays even indexes, or odd
 * ones when the game starts with Black to move (`offset` 1)
 */
export function summarizeSides(losses: (number | null)[], offset = 0): { w: SideSummary; b: SideSummary } {
  const summarize = (parity: number): SideSummary => {
    const side = losses.filter((loss, i): loss is number => (i + offset) % 2 === parity && loss !== null);
    const accuracy = sideAccuracy(side);
    return { accuracy, rating: accuracy === null ? null : estimateRating(accuracy) };
  };
  return { w: summarize(0), b: summarize(1) };
}
