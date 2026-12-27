import { memo, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, X } from 'lucide-react';
import type { GameReview } from '../review/useGameReview';
import { pokeLine, shownReaction } from '../review/mascot';
import { POKE_ANGRY_S, POKE_RAGE_S, type PokeKind } from '../mascot/spiritModel';
import { getLanguage, isTranslationKey, t, useLanguage } from '../i18n';
import { moveNumberLabel, startInfo } from '../startPosition';
import { ERROR_CLASSES, MoveClassBadge } from './MoveClassBadge';
import { MascotSpirit } from './MascotSpirit';
import { useMinWidth } from '../hooks/useMinWidth';
import { COMPACT_BELOW } from '../hooks/useBoardWidth';

interface MoveCommentaryProps {
  review: GameReview;
  /** Game moves (SAN); none for a pasted FEN */
  moves: string[];
  /** Starting position when it isn't the standard one */
  startFen?: string;
  /** Current game move index (number of game moves played on the board) */
  currentMoveIndex: number;
  /** Whether the board is flipped: the player is the side at its bottom, Shade roots against them */
  flipped: boolean;
  /** No game loaded yet: he waits for one */
  importing?: boolean;
  /** The comment's lines can be shown on the board (the analysis screen): the button starts, pauses and
   *  resumes them */
  onToggleLine?: () => void;
  /** Leaves the line: back to the game */
  onCloseLine?: () => void;
  /** The line on the board; `ended` on its last position */
  lineState?: 'closed' | 'playing' | 'paused' | 'ended';
  /** Under the speech bubble: the importer (hidden by itself while a game is loaded) */
  children?: ReactNode;
}

/**
 * The card at the top of the analysis sidebar (above the board where the sidebar is under it): Shade,
 * large, with his name and the shown move beside him (its class badge; the class's name only in the
 * badge's tooltip: his face and line already tell it; for an error the engine's best move), then his
 * line (src/review/mascot.ts) in a speech bubble of a fixed height, so the panels below don't jump while
 * stepping through the game (the review's button, ReviewActionSlot, is under Flip board). Before an
 * import he waits for a game, and the importer (children) is under the bubble. On phones the card is
 * compact: Shade smaller beside the move and the bubble. When the comment tells a line, a button beside
 * the move plays it on the board (src/review/commentLine.ts).
 */
export const MoveCommentary = memo(function MoveCommentary({ review, moves, startFen, currentMoveIndex, flipped, importing, onToggleLine, onCloseLine, lineState = 'closed', children }: MoveCommentaryProps) {
  // Memoized, so it follows the language itself
  useLanguage();
  const start = useMemo(() => startInfo(startFen), [startFen]);

  // In despair he lies as a puddle and stays so from move to move, until a middle or strong emotion gets
  // him up (src/review/mascot.ts): the last reaction shown is remembered, apart for each game
  const puddle = useRef(false);
  const puddleGame = useRef(moves);
  if (importing || puddleGame.current !== moves) {
    puddle.current = false;
    puddleGame.current = moves;
  }
  // Made furious by pokes while lying as a puddle, he gets up angry and stays so on this move
  const [sulkAt, setSulkAt] = useState<number | null>(null);
  const sulking = sulkAt === currentMoveIndex;
  const shownIndex = useRef(currentMoveIndex);
  shownIndex.current = currentMoveIndex;
  const input = { review, moves, currentMoveIndex, side: flipped ? ('w' as const) : ('b' as const), hasLine: isTranslationKey };
  const mascot = importing
    ? ({ frame: 'idle', line: 'mascot.import' } as const)
    : sulking
      ? { ...shownReaction(input), frame: 'anger' as const }
      : shownReaction({ ...input, puddle: puddle.current });
  puddle.current = mascot.frame === 'despair';
  const lying = useRef(false);
  lying.current = mascot.frame === 'despair';

  // A poke: he snaps at it instead of his line, for as long as his anger at it lasts (a new move, or the
  // anger over, brings his line back); the card cycles through the poke lines. Another poke while it
  // lasts keeps the line and only makes it last longer (a new line when anger turns to rage)
  const [poke, setPoke] = useState<{ n: number; kind: PokeKind; at: number } | null>(null);
  const pokes = useRef(0);
  const onPoke = useCallback((kind: PokeKind) => {
    if (kind === 'rage' && lying.current) setSulkAt(shownIndex.current);
    setPoke((prev) => (prev && prev.kind === kind ? { ...prev, at: performance.now() } : { n: pokes.current++, kind, at: performance.now() }));
  }, []);
  useEffect(() => {
    if (!poke) return;
    const timer = setTimeout(() => setPoke(null), (poke.kind === 'rage' ? POKE_RAGE_S : POKE_ANGRY_S) * 1000);
    return () => clearTimeout(timer);
  }, [poke]);
  useEffect(() => {
    setPoke(null);
    setSulkAt(null);
  }, [currentMoveIndex, importing]);

  const line = poke ? t(pokeLine(poke.n, poke.kind)) : mascot.line ? t(mascot.line) : '';

  // The move on the board: its class and, for errors, the engine's best move instead
  const index = currentMoveIndex - 1;
  const moveClass = currentMoveIndex > 0 ? review.classes[index] : null;
  const best = currentMoveIndex > 0 ? review.bestMoves[index] : null;
  // The move's comment (the review server's, in the site's language): the tactic it allows or missed, or
  // its own; not while he snaps at a poke
  const comment = !poke && currentMoveIndex > 0 ? (review.comments[index]?.[getLanguage()] ?? '') : '';
  // The comment names the best move when it tells what it missed
  const showBest = !!best && !!moveClass && ERROR_CLASSES.includes(moveClass) && !review.bestInComment[index];
  // Phones (as the boards' compact layout, COMPACT_BELOW)
  const compact = !useMinWidth(COMPACT_BELOW);

  // Beside the move, not in the bubble: a long comment scrolls there, and the card's height stays the same.
  // On a phone's narrow line only the icons while the line is open
  const isLineOpen = lineState !== 'closed';
  const lineLabel = t(lineState === 'playing' ? 'comment.pause' : lineState === 'paused' ? 'comment.resume' : 'comment.show');
  const LineIcon = lineState === 'playing' ? Pause : Play;
  const iconOnly = compact && isLineOpen;
  const lineButtons = onToggleLine && (
    <div className={`flex shrink-0 items-center gap-1 ${compact ? 'h-6' : 'mt-1.5 h-7'}`}>
      <button
        type="button"
        data-show-line={lineState}
        onClick={onToggleLine}
        aria-label={lineLabel}
        title={isLineOpen ? lineLabel : t('comment.showHint')}
        className={`inline-flex h-full items-center justify-center gap-1 rounded-md bg-steel-blue text-xs font-medium text-white transition-colors hover:bg-steel-blue-dark ${iconOnly ? 'w-9' : 'px-2'}`}
      >
        <LineIcon className="size-3" aria-hidden />
        {!iconOnly && lineLabel}
      </button>
      {isLineOpen && (
        <button
          type="button"
          onClick={onCloseLine}
          aria-label={t('nav.backToGame')}
          title={t('nav.backToGame')}
          className={`inline-flex h-full items-center justify-center rounded-md bg-gray-700 text-white transition-colors hover:bg-gray-600 ${compact ? 'w-9' : 'w-7'}`}
        >
          <X className="size-3.5" aria-hidden />
        </button>
      )}
    </div>
  );

  // A pasted position has no moves. The badge's glow spills past its box: the negative margin and
  // padding make room for it
  const moveRow = moves.length > 0 && (
    <div
      data-current-move
      className={`-mx-2 flex items-center gap-x-2 px-2 ${compact ? 'min-w-0 flex-1 flex-nowrap overflow-hidden whitespace-nowrap' : 'mt-1 flex-wrap gap-y-0.5'}`}
    >
      {currentMoveIndex === 0 ? (
        <span className="truncate text-gray-400">{t('nav.startPosition')}</span>
      ) : (
        <>
          <span className="inline-flex shrink-0 items-center gap-2">
            {moveClass && <MoveClassBadge moveClass={moveClass} size={compact ? 18 : 20} animated />}
            <span className={`${compact ? 'text-sm' : 'text-base'} font-semibold text-gray-100`}>
              {moveNumberLabel(index, start)} {moves[index]}
            </span>
          </span>
          {showBest && best && (
            // The words give way on a narrow line, the move stays whole
            <span className="flex min-w-0 gap-x-1 text-gray-400">
              <span className="truncate">{t('review.bestWas')}</span> <span className="shrink-0 font-semibold text-green-400">{best.san}</span>
            </span>
          )}
        </>
      )}
    </div>
  );

  // What he says. The bubble has a fixed height, so the panels below don't jump while stepping through
  // the game (a longer text scrolls, the whole of it in the tooltip); a short text sits in its middle
  const bubble = (
    <div
      data-mascot-text
      className="scrollbar-thin relative flex h-24 flex-col overflow-y-auto rounded-lg bg-gray-800 px-3 py-2"
      title={[line, comment].filter(Boolean).join(' ') || undefined}
    >
      <div className="my-auto">
        {(line || comment) && (
          <p data-mascot-line className="text-gray-100">
            {line && <span className="font-medium">{line}</span>}
            {line && comment && ' '}
            {comment && (
              <span data-move-comment className="text-gray-400">
                {comment}
              </span>
            )}
          </p>
        )}
        {review.error && <p className="mt-1 text-red-400">{t('review.failed')}</p>}
      </div>
    </div>
  );

  // Phones: Shade smaller at the left, the move (his name before a game) on one line beside him and the
  // bubble under it, his bottom level with the bubble's, its tail near its bottom pointing at his middle. Elsewhere: Shade large with his name and the move beside him, the
  // bubble across the card under them, its tail pointing up at him. The text is positioned, so it is drawn
  // over his canvas where that spills under it
  return (
    <section
      aria-label={t('mascot.name')}
      className="text-sm leading-5"
    >
      {compact ? (
        <div className="flex items-start gap-2">
          <MascotSpirit key="compact" frame={mascot.frame} cue={currentMoveIndex} onPoke={onPoke} size={104} slot={72} glow={[90, 76]} className="self-end" />
          <div className="relative min-w-0 flex-1">
            <div className="flex h-6 items-center gap-2">
              {/* The line is narrow: the move takes the name's place once there is one */}
              {moveRow || <p className="font-display text-base leading-6 text-gray-100">{t('mascot.name')}</p>}
              {lineButtons}
            </div>
            <div className="relative mt-1.5">
              <span aria-hidden className="absolute -left-1.5 bottom-[30px] size-3 rotate-45 rounded-[2px] bg-gray-800" />
              {bubble}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <MascotSpirit key="full" frame={mascot.frame} cue={currentMoveIndex} onPoke={onPoke} size={160} slot={112} glow={[130, 76]} />
            <div className="relative min-w-0 flex-1">
              <p className="font-display text-lg leading-6 text-gray-100">{t('mascot.name')}</p>
              {moveRow}
              {lineButtons}
            </div>
          </div>
          <div className="relative mt-3">
            <span aria-hidden className="absolute -top-1.5 left-[50px] size-3 rotate-45 rounded-[2px] bg-gray-800" />
            {bubble}
          </div>
        </>
      )}
      {children}
    </section>
  );
});
