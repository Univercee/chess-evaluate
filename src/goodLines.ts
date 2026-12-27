import type { PrincipalVariation } from './hooks/useStockfish';
import { winPercent } from './review/evaluation';

/** Win-% a shown line may lose against the best one: a bigger loss would be a mistake (10+) */
export const MAX_LINE_LOSS = 10;

/**
 * The engine lines worth showing (the best lines panel and its arrows): the best line, and the others
 * that lose less than `MAX_LINE_LOSS` win-% against it, so none of them is a mistake or a blunder. When
 * the best line mates, only the lines that mate too; when even the best line gets mated, it alone (the
 * longest defense). The lines are sorted by rank, best first.
 */
export function goodLines(lines: PrincipalVariation[]): PrincipalVariation[] {
  const best = lines[0];
  if (!best) return lines;
  if (best.score.type === 'mate' && best.score.value > 0) {
    return lines.filter((line) => line.score.type === 'mate' && line.score.value > 0);
  }
  if (best.score.type === 'mate') return [best];
  const bestWin = winPercent(best.score);
  return lines.filter((line) => bestWin - winPercent(line.score) < MAX_LINE_LOSS);
}
