import { Chess } from 'chess.js';
import type { StockfishScore } from '../hooks/useStockfish';

/**
 * What the site keeps of the review's evaluation: the move classes (the rules that give them run on the
 * review server, chess-evaluate-backend, a private repository), the engine's lines the browser sends it,
 * the Lichess formula for the win-% (the graph, the best lines' filter) and the finished positions'
 * scores (no search for them).
 */

export type MoveClass =
  | 'brilliant'
  | 'only'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder'
  | 'forced';

/** Engine line; score is relative to the side to move in the evaluated position */
export interface EngineLine {
  score: StockfishScore;
  pv: string[];
}

/** Engine evaluation of a position: best lines first (MultiPV) */
export interface PositionEval {
  lines: EngineLine[];
}

const CP_CEILING = 1000;

/**
 * Win probability (0-100) for the side to move
 */
export function winPercent(score: StockfishScore): number {
  const cp =
    score.type === 'mate'
      ? score.value > 0
        ? CP_CEILING
        : -CP_CEILING // mate 0: the side to move is checkmated
      : Math.max(-CP_CEILING, Math.min(CP_CEILING, score.value));
  const winningChances = 2 / (1 + Math.exp(-0.00368208 * cp)) - 1;
  return 50 + 50 * winningChances;
}

/**
 * Evaluation of a finished position, which the engine doesn't analyze: no legal moves, or (`drawn`)
 * the game's final position drawn by rule (repetition, insufficient material, 50 moves), which the
 * engine would otherwise score as if play went on
 */
export function terminalEval(fen: string, drawn = false): PositionEval | null {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) return { lines: [{ score: { type: 'mate', value: 0 }, pv: [] }] };
  if (chess.isStalemate() || drawn) return { lines: [{ score: { type: 'cp', value: 0 }, pv: [] }] };
  return null;
}
