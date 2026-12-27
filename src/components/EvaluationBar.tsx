import { memo } from 'react';
import { Color } from 'chess.js';
import { StockfishScore } from '../hooks/useStockfish';

interface EvaluationBarProps {
  score: StockfishScore | null;
  /** 25px on phones (useBoardLayout), 40px otherwise */
  width?: number;
  height: number;
  currentMove: Color;
  /** Result of a finished game; replaces the engine score */
  result?: '1-0' | '0-1' | '1/2-1/2';
  /** Board seen from Black: White's part of the bar is on top */
  flipped?: boolean;
}

/**
 * Vertical evaluation bar showing position advantage
 * Similar to chess.com and lichess.org evaluation bars
 */
function EvaluationBarComponent({ score, width = 40, height, currentMove, result, flipped = false }: EvaluationBarProps) {
  // The narrow bar: smaller text, a thinner border and a smaller radius
  const compact = width < 40;
  // Stockfish scores are relative to the side to move; normalize to White's perspective
  const whiteScore = score && {
    ...score,
    value: currentMove === 'w' ? score.value : -score.value,
  };

  // Calculate fill percentage (50% = equal position)
  // Positive score = white advantage (bar fills from bottom)
  // Negative score = black advantage (bar fills from top)
  const getFillPercentage = () => {
    if (result) return result === '1-0' ? 100 : result === '0-1' ? 0 : 50;
    if (!whiteScore) return 50; // Equal position by default

    if (whiteScore.type === 'mate') {
      // Mate scores show as 100% or 0%
      return whiteScore.value > 0 ? 100 : 0;
    }

    // Convert centipawns to percentage
    // 100 centipawns = 1 pawn = significant advantage
    // Clamp between 10% and 90% for visual clarity
    const pawns = whiteScore.value / 100;
    const percentage = 50 + (pawns * 5); // 1 pawn = 5% shift
    return Math.max(10, Math.min(90, percentage));
  };

  // Format score text
  const getScoreText = () => {
    if (result) return result === '1/2-1/2' ? '½-½' : result;
    if (!whiteScore) return '0.0';

    if (whiteScore.type === 'mate') {
      return `M${Math.abs(whiteScore.value)}`;
    }

    const pawns = whiteScore.value / 100;
    const sign = pawns > 0 ? '+' : '';
    // "+12.3" doesn't fit the narrow bar: whole pawns from 10 up
    return `${sign}${pawns.toFixed(compact && Math.abs(pawns) >= 10 ? 0 : 1)}`;
  };

  // Determine text color based on background
  const getTextColor = () => {
    if (result) return result === '0-1' ? 'text-white' : 'text-gray-800';
    if (!whiteScore) return 'text-gray-600';

    return whiteScore.value >= 0 ? 'text-gray-800' : 'text-white';
  };

  const fillPercentage = getFillPercentage();
  const scoreText = getScoreText();
  const textColor = getTextColor();

  return (
    <div
      data-eval-bar
      className={`relative bg-gray-800 overflow-hidden border-gray-700 ${compact ? 'rounded border' : 'rounded-lg border-2'}`}
      style={{ width: `${width}px`, height: `${height}px` }}
    >
      {/* White's part over Black's: resized by a transform, so the compositor animates it without layout */}
      <div className="absolute inset-0 bg-gray-900" />
      <div
        className={`absolute inset-0 bg-gray-100 transition-transform duration-500 ease-out ${flipped ? 'origin-top' : 'origin-bottom'}`}
        style={{ transform: `scaleY(${fillPercentage / 100})` }}
      />

      {/* Score text */}
      <div className="absolute inset-0 flex items-center justify-center">
        <span className={`${compact ? 'text-[9px] tracking-tighter' : 'text-xs'} font-bold ${textColor} drop-shadow-lg`}>
          {scoreText}
        </span>
      </div>

      {/* Center line indicator */}
      <div className="absolute left-0 right-0 top-1/2 h-0.5 bg-gray-500 opacity-30" />
    </div>
  );
}

/**
 * Re-render only when the displayed values change. App passes the score together with the side to
 * move of its own position (useDisplayedScore), so currentMove never changes ahead of the score.
 */
const isSameScore = (prev: EvaluationBarProps, next: EvaluationBarProps) =>
  prev.width === next.width &&
  prev.height === next.height &&
  prev.currentMove === next.currentMove &&
  prev.result === next.result &&
  prev.flipped === next.flipped &&
  prev.score?.type === next.score?.type &&
  prev.score?.value === next.score?.value;

export const EvaluationBar = memo(EvaluationBarComponent, isSameScore);
