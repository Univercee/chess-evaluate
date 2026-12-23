import { useMemo } from 'react';
import { BoardArrow } from '../components/BoardArrows';
import { formatScore } from '../components/PrincipalVariations';
import { goodLines } from '../goodLines';
import { StockfishAnalysis } from './useStockfish';
import { usePersistentState } from './usePersistentState';

/** The engine arrows' color */
export const ENGINE_ARROW_COLOR = '#22c55e';

/**
 * The engine's arrows on a board (the analysis and Play screens): one for the first move of each best
 * line, tagged with its evaluation as the best lines panel writes it. The other lines' arrows and the
 * tags can be turned off in that panel (`arrowOptions`, its switches; remembered per browser, shared by
 * both screens). Shown only for the lines of the position on the board, and only for lines worth playing
 * (`goodLines`: none that is a mistake, only mates while there is one).
 */
export function useEngineArrows(analysis: StockfishAnalysis, fen: string, show: boolean) {
  const [otherLines, setOtherLines] = usePersistentState('otherLineArrows', false);
  const [scores, setScores] = usePersistentState('arrowScores', false);
  const sideToMove = fen.split(' ')[1];

  // A string ("e2e4 +0.26|…"), so the arrows change only when a move or a score does: the search
  // updates the lines all the time
  const key =
    show && analysis.fen === fen
      ? goodLines(analysis.lines)
          .slice(0, otherLines ? undefined : 1)
          .map((line) => (line.moves[0] ? `${line.moves[0]}${scores ? ` ${formatScore(line.score, sideToMove)}` : ''}` : ''))
          .join('|') || (analysis.bestMove ?? '')
      : '';

  const arrows = useMemo(() => {
    const list: BoardArrow[] = [];
    for (const entry of key.split('|')) {
      const [move, score] = entry.split(' ');
      // From UCI notation (e.g., "e2e4")
      if (!move || move.length < 4) continue;
      // Paper while White is ahead or level, ink while Black is, as the panel's scores
      const label = score ? { text: score, light: !score.startsWith('-') } : undefined;
      list.push({ from: move.slice(0, 2), to: move.slice(2, 4), color: ENGINE_ARROW_COLOR, label });
    }
    return list;
  }, [key]);

  const arrowOptions = useMemo(
    () => ({ otherLines, onOtherLinesChange: setOtherLines, scores, onScoresChange: setScores }),
    [otherLines, setOtherLines, scores, setScores]
  );

  return { arrows, arrowOptions };
}
