import { memo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { GameReview } from '../review/useGameReview';
import { MoveClass } from '../review/classify';
import { summarizeSides } from '../review/accuracy';
import { ERROR_CLASSES, MOVE_CLASS_META, MOVE_CLASS_ORDER, MoveClassBadge, moveClassTextColor } from './MoveClassBadge';
import { EvalGraph } from './EvalGraph';
import { t, useLanguage } from '../i18n';
import { goal } from '../analytics';
import { colorAt, moveNumberLabel, startInfo } from '../startPosition';

interface GameReviewPanelProps {
  /** Players' platform ratings: the game rating is anchored on them (otherwise estimated from accuracy) */
  ratings?: { w?: number; b?: number };
  review: GameReview;
  /** Whether the review was started; it doesn't run by default */
  isRequested: boolean;
  onRequestChange: (requested: boolean) => void;
  /** Game moves (SAN) */
  moves: string[];
  /** Starting position when it isn't the standard one */
  startFen?: string;
  /** Current game move index (number of game moves played on the board) */
  currentMoveIndex: number;
  /** Go to the position after the given game move (1-based ply) */
  onJump: (ply: number) => void;
  /** The evaluation graph from Black's side */
  flipped?: boolean;
  className?: string;
}

/**
 * Review summary: analysis progress, the evaluation graph, then counts of each move class per side.
 * Clicking a count jumps to that side's next move of that class (wrapping around).
 */
export const GameReviewPanel = memo(function GameReviewPanel({
  ratings,
  review,
  isRequested,
  onRequestChange,
  moves,
  startFen,
  currentMoveIndex,
  onJump,
  flipped = false,
  className = '',
}: GameReviewPanelProps) {
  // Memoized, so it follows the language itself
  useLanguage();
  // Expanded by default; not persisted, so every page and game load starts expanded
  const [isCollapsed, setIsCollapsed] = useState(false);

  const start = startInfo(startFen);
  // Plies (1-based) per class and side
  const plies: Record<MoveClass, { w: number[]; b: number[] }> = Object.fromEntries(
    MOVE_CLASS_ORDER.map((c) => [c, { w: [], b: [] }])
  ) as any;
  review.classes.forEach((moveClass, i) => {
    if (moveClass) plies[moveClass][colorAt(i, start)].push(i + 1);
  });

  const jumpToNext = (list: number[]) => {
    const next = list.find((ply) => ply > currentMoveIndex) ?? list[0];
    if (next !== undefined) onJump(next);
  };

  // Accuracy and rating once every position is evaluated
  const isComplete = !review.isRunning && review.total > 0 && review.evaluated === review.total;
  const sides = isComplete ? summarizeSides(review.losses, start.offset, ratings) : null;
  const isRatingAnchored = ratings?.w !== undefined || ratings?.b !== undefined;

  // The move on the board: its class and, for errors, the engine's best move instead
  const currentClass = currentMoveIndex > 0 ? review.classes[currentMoveIndex - 1] : null;
  const currentBest = currentMoveIndex > 0 ? review.bestMoves[currentMoveIndex - 1] : null;
  const moveNumber = currentMoveIndex > 0 ? moveNumberLabel(currentMoveIndex - 1, start) : '';

  const progress = review.total ? Math.round((review.evaluated / review.total) * 100) : 0;

  const countButton = (list: number[], moveClass: MoveClass) => (
    <button
      onClick={() => jumpToNext(list)}
      disabled={list.length === 0}
      className="w-10 text-center rounded font-mono tabular-nums transition-colors enabled:hover:bg-gray-700 disabled:text-gray-600 disabled:cursor-default"
      style={list.length ? { color: moveClassTextColor(moveClass) } : undefined}
    >
      {list.length}
    </button>
  );

  return (
    <div className={`bg-gray-800 rounded-lg p-3 ${className}`}>
      <div className={`flex items-center gap-2 text-sm text-gray-400 ${isCollapsed ? '' : 'mb-2'}`}>
        <h2 className="flex-1 min-w-0">
          <button
            onClick={() => setIsCollapsed(!isCollapsed)}
            aria-expanded={!isCollapsed}
            className="max-w-full inline-flex items-center gap-1 text-left hover:text-white transition-colors"
          >
            <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${isCollapsed ? '-rotate-90' : ''}`} />
            <span className="truncate">{t('review.title')}</span>
          </button>
        </h2>
        {review.isRunning && <span className="shrink-0 font-mono">{progress}%</span>}
        {review.error && <span className="shrink-0 text-red-400">{t('review.failed')}</span>}
      </div>

      {!isCollapsed && !isRequested && (
        <>
          <p className="text-xs text-gray-400 mb-2">{t('review.hint')}</p>
          <button
            onClick={() => {
              goal('review_start');
              onRequestChange(true);
            }}
            className="w-full py-2 bg-steel-blue hover:bg-steel-blue-dark text-white rounded-md font-medium transition-colors"
          >
            {t('review.start')}
          </button>
        </>
      )}

      {!isCollapsed && isRequested && (
        <>
          {review.isRunning && (
            <div className="flex items-center gap-2 mb-2">
              <div
                className="flex-1 h-1.5 bg-gray-900 rounded-full overflow-hidden"
                role="progressbar"
                aria-valuenow={progress}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={t('review.analyzing')}
              >
                <div className="h-full bg-glow transition-[width]" style={{ width: `${progress}%` }} />
              </div>
              <button
                onClick={() => onRequestChange(false)}
                className="shrink-0 px-2 py-0.5 text-xs text-gray-300 hover:text-white bg-gray-700 hover:bg-gray-600 rounded transition-colors"
              >
                {t('review.stop')}
              </button>
            </div>
          )}

          {/* Above the current move's row, which comes and goes: the graph stays put while dragged along */}
          {review.total > 0 && (
            <EvalGraph
              whiteWin={review.whiteWin}
              classes={review.classes}
              currentMoveIndex={currentMoveIndex}
              onJump={onJump}
              flipped={flipped}
              className="mb-2"
            />
          )}

          {currentClass && (
            <div className="flex items-center gap-2 mb-2 px-1 text-sm min-w-0">
              <MoveClassBadge moveClass={currentClass} size={18} animated />
              <span className="text-gray-100 font-semibold shrink-0">
                {moveNumber} {moves[currentMoveIndex - 1]}
              </span>
              <span className="truncate" style={{ color: moveClassTextColor(currentClass) }}>
                {t(MOVE_CLASS_META[currentClass].label)}
              </span>
              {currentBest && ERROR_CLASSES.includes(currentClass) && (
                <span className="ml-auto shrink-0 text-gray-400">
                  {t('review.bestWas')} <span className="text-green-400 font-semibold">{currentBest.san}</span>
                </span>
              )}
            </div>
          )}

          <div className="bg-gray-900 rounded-md py-1 text-sm">
            <div className="flex items-center gap-2 px-2 pb-1 text-xs text-gray-500">
              <span className="flex-1" />
              <span className="w-10 text-center">{t('player.white')}</span>
              <span className="w-10 text-center">{t('player.black')}</span>
            </div>
            {sides && (
              <>
                <div className="flex items-center gap-2 px-2 h-6">
                  <span className="flex-1 min-w-0 truncate text-gray-200">{t('review.accuracy')}</span>
                  {(['w', 'b'] as const).map((side) => (
                    <span key={side} className="w-10 text-center font-display font-semibold tabular-nums text-gray-100">
                      {sides[side].accuracy === null ? '—' : sides[side].accuracy!.toFixed(1)}
                    </span>
                  ))}
                </div>
                <div className="flex items-center gap-2 px-2 h-6 mb-1" title={t(isRatingAnchored ? 'review.ratingHintRated' : 'review.ratingHint')}>
                  <span className="flex-1 min-w-0 truncate text-gray-200">{t('review.rating')}</span>
                  {(['w', 'b'] as const).map((side) => (
                    <span key={side} className="w-10 text-center font-display font-semibold tabular-nums text-gray-100">
                      {sides[side].rating ?? '—'}
                    </span>
                  ))}
                </div>
              </>
            )}
            {MOVE_CLASS_ORDER.map((moveClass) => (
              <div key={moveClass} className="flex items-center gap-2 px-2 h-6">
                <MoveClassBadge moveClass={moveClass} size={16} />
                <span className="flex-1 min-w-0 truncate text-gray-200">{t(MOVE_CLASS_META[moveClass].label)}</span>
                {countButton(plies[moveClass].w, moveClass)}
                {countButton(plies[moveClass].b, moveClass)}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
});
