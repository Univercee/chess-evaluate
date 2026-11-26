import { useEffect, useState } from 'react';
import { Color } from 'chess.js';
import { StockfishAnalysis, StockfishScore } from './useStockfish';

/** Shallow depths swing a lot; the bar waits for this depth before showing a new position's score */
const MIN_STABLE_DEPTH = 10;
/** ...or for this long, so a slow engine still updates the bar */
const MAX_WAIT_MS = 600;

export interface DisplayedScore {
  score: StockfishScore;
  /** Side to move in the position the score belongs to (the score is relative to it) */
  turn: Color;
}

/**
 * Score for the evaluation bar. After a move it keeps showing the previous score (instead of
 * jumping to 0.0 and through the noisy first depths) until the new search reaches
 * MIN_STABLE_DEPTH, finishes, or MAX_WAIT_MS passes; then it follows the search.
 * The score always comes paired with its position's side to move, so it is never flipped with
 * the wrong turn.
 */
export function useDisplayedScore(analysis: StockfishAnalysis, fen: string): DisplayedScore | null {
  const [shown, setShown] = useState<DisplayedScore | null>(null);
  const [waitedFen, setWaitedFen] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setWaitedFen(fen), MAX_WAIT_MS);
    return () => clearTimeout(timer);
  }, [fen]);

  const score = analysis.fen === fen ? analysis.score : null;
  const isReady =
    !!score && (analysis.depth >= MIN_STABLE_DEPTH || !analysis.isThinking || waitedFen === fen);

  useEffect(() => {
    if (isReady && score) setShown({ score, turn: fen.split(' ')[1] as Color });
    // score fields are compared by value, so a new object with the same value doesn't re-render
  }, [isReady, score?.type, score?.value, fen]);

  return shown;
}
