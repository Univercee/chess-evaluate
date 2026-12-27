import { memo, ReactNode, Ref, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Undo2, X } from 'lucide-react';
import { t, useLanguage } from '../i18n';
import { MoveClass } from '../review/evaluation';
import { MoveClassBadge } from './MoveClassBadge';
import { useStableCallback } from '../hooks/useStableCallback';
import { startInfo } from '../startPosition';

/** A line shown on the board (a comment's, on the analysis screen): a variation given whole, with a place in it */
export interface ShownLine {
  /** Game moves before its first move */
  ply: number;
  /** All its moves (SAN) */
  moves: string[];
  /** How many of them are played on the board */
  step: number;
  canGoForward: boolean;
  onStep: (step: number) => void;
  onPrevious: () => void;
  onNext: () => void;
  onLeave: () => void;
}

interface MoveNavigatorProps {
  moves: string[];
  currentMoveIndex: number;
  onMoveChange: (index: number) => void;
  /** User's own moves (SAN) played from the position at currentMoveIndex */
  variation?: string[];
  onVariationChange?: (variation: string[]) => void;
  /** A line shown instead of the variation: the buttons and the arrow keys step through it */
  line?: ShownLine | null;
  /** Review classification per game move (index = ply - 1) */
  moveClasses?: (MoveClass | null)[];
  /** Shown in the list while there are no moves */
  emptyText?: string;
  /** Starting position when it isn't the standard one: sets the first move number and side */
  startFen?: string;
  /** The arrow keys, Home and End step through the moves: off while the screen is hidden */
  keyboard?: boolean;
  /** Under the navigation buttons, shown with the list collapsed too (the analysis screen's review) */
  footer?: ReactNode;
  className?: string;
}

interface MoveCellProps {
  index: number;
  move: string;
  isCurrent: boolean;
  /** The variation starts from this (current) move */
  hasVariation: boolean;
  isLocked: boolean;
  moveClass: MoveClass | null;
  buttonRef?: Ref<HTMLButtonElement>;
  onSelect: (index: number) => void;
  /** Re-renders the badge's name in another language */
  language: string;
}

/** A game move in the list. Memoized: a step changes two of them, not the whole game's */
const MoveCell = memo(function MoveCell({ index, move, isCurrent, hasVariation, isLocked, moveClass, buttonRef, onSelect }: MoveCellProps) {
  return (
    <button
      ref={buttonRef}
      onClick={() => onSelect(index)}
      disabled={isLocked}
      className={`flex items-center justify-between gap-1 text-left px-2 py-0.5 rounded font-medium transition-colors disabled:text-gray-600 disabled:cursor-not-allowed ${
        isCurrent
          ? hasVariation
            ? 'bg-steel-blue/30 text-gray-100'
            : 'bg-steel-blue text-white'
          : 'text-gray-200 enabled:hover:bg-gray-700'
      }`}
    >
      <span className="truncate">{move}</span>
      {moveClass && <MoveClassBadge moveClass={moveClass} size={14} className={isLocked ? 'opacity-40' : ''} />}
    </button>
  );
});

/**
 * Component for navigating through moves of an imported game.
 * Supports keyboard: ←/→ previous/next, Home/End first/last.
 *
 * While a variation exists, moving forward along the game is blocked:
 * "previous" takes back the last variation move, and "first", clicking an
 * earlier game move or the close button leave the variation.
 * A shown line (`line`) is listed as a variation too, but whole: the buttons and
 * keys go both ways along it, and any game move leaves it.
 */
export const MoveNavigator = memo(function MoveNavigator({
  moves,
  currentMoveIndex,
  onMoveChange,
  variation = [],
  onVariationChange,
  line = null,
  moveClasses = [],
  emptyText,
  startFen,
  keyboard = true,
  footer,
  className = '',
}: MoveNavigatorProps) {
  // Memoized, so it follows the language itself
  const language = useLanguage();
  // When Black moves first, the first row's White cell stays empty
  const { offset, firstMoveNumber } = startInfo(startFen);
  const listRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);
  // Collapsing hides the move list; the navigation buttons stay (the only way to step on touch screens)
  // Collapsed on every page load, so the review under the buttons is in view right away
  const [isCollapsed, setIsCollapsed] = useState(true);

  const hasVariation = variation.length > 0;
  const canGoBack = !!line || hasVariation || currentMoveIndex > 0;
  const canGoForward = line ? line.canGoForward : !hasVariation && currentMoveIndex < moves.length;

  const goTo = (index: number) => onMoveChange(Math.max(0, Math.min(moves.length, index)));

  const goBack = () => {
    if (line) line.onPrevious();
    else if (hasVariation) onVariationChange?.(variation.slice(0, -1));
    else if (currentMoveIndex > 0) goTo(currentMoveIndex - 1);
  };

  const goForward = () => {
    if (line) line.onNext();
    else if (canGoForward) goTo(currentMoveIndex + 1);
  };

  const goToLast = () => {
    if (line) line.onStep(line.moves.length);
    else if (canGoForward) goTo(moves.length);
  };

  const goToFirst = () => (line ? line.onStep(0) : goTo(0));

  // Keyboard navigation (ignored while typing in form fields)
  const keyActions = useRef<Record<string, () => void>>({});
  keyActions.current = {
    ArrowLeft: goBack,
    ArrowRight: goForward,
    Home: goToFirst,
    End: goToLast,
  };

  useEffect(() => {
    if (!keyboard) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('input, textarea, select, [contenteditable="true"]')) return;

      const action = keyActions.current[e.key];
      if (!action) return;

      e.preventDefault();
      action();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [keyboard]);

  // Keep the current move visible inside the list without scrolling the page
  useEffect(() => {
    const list = listRef.current;
    const active = activeRef.current;
    if (!list) return;
    if (!active) {
      list.scrollTop = 0;
      return;
    }
    // The list is the nearest positioned ancestor, so offsetTop is already relative to it
    const top = active.offsetTop;
    if (top < list.scrollTop) list.scrollTop = top - 4;
    else if (top + active.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = top + active.offsetHeight - list.clientHeight + 4;
    }
  }, [currentMoveIndex, variation.length, line?.ply, line?.step, isCollapsed]);

  // Group moves in pairs: [white, black], by their index in the list (-1: the empty first White cell)
  const rows = Array.from({ length: Math.ceil((moves.length + offset) / 2) }, (_, i) => [
    2 * i - offset,
    2 * i + 1 - offset,
  ]);

  const onCell = useStableCallback((index: number) => goTo(index + 1));
  const renderMove = (index: number) => {
    const move = index >= 0 ? moves[index] : undefined;
    if (!move) return <span className="px-2 text-gray-600">{index < 0 ? '…' : ''}</span>;
    const isCurrent = index + 1 === currentMoveIndex;
    return (
      <MoveCell
        index={index}
        move={move}
        isCurrent={isCurrent}
        hasVariation={(!!line || hasVariation) && isCurrent}
        // With a variation, later game moves are unreachable until the variation is left
        isLocked={!line && hasVariation && index + 1 > currentMoveIndex}
        moveClass={moveClasses[index] ?? null}
        buttonRef={isCurrent && (line ? line.step === 0 : !hasVariation) ? activeRef : undefined}
        onSelect={onCell}
        language={language}
      />
    );
  };

  // The variation listed: the user's moves after the current game move, or the shown line after its own;
  // `listedStep` of its moves are on the board
  const listed = line ? line.moves : variation;
  const listedFrom = line ? line.ply : currentMoveIndex;
  const listedStep = line ? line.step : variation.length;
  const leave = () => (line ? line.onLeave() : onVariationChange?.([]));

  // It is shown under the game move it starts after, numbered from that position
  const renderVariation = () => (
    <div className="mx-1 my-1 pl-2 pr-1 py-1 border-l-2 border-glow bg-glow/10 rounded-r flex items-start gap-1">
      <div className="flex flex-wrap items-center gap-x-0.5 gap-y-0.5 flex-1 min-w-0">
        {listed.map((move, i) => {
          const ply = listedFrom + i + offset;
          const moveNumber = firstMoveNumber + Math.floor(ply / 2);
          const isWhite = ply % 2 === 0;
          const prefix = isWhite ? `${moveNumber}.` : i === 0 ? `${moveNumber}...` : '';
          const isShown = i === listedStep - 1;
          return (
            <span key={i} className="flex items-center">
              {prefix && <span className="text-gray-500 font-mono text-xs mr-0.5">{prefix}</span>}
              <button
                ref={isShown ? activeRef : undefined}
                onClick={() => (line ? line.onStep(i + 1) : onVariationChange?.(variation.slice(0, i + 1)))}
                aria-current={isShown || undefined}
                className={`px-1.5 py-0.5 rounded italic transition-colors ${
                  isShown ? 'bg-steel-blue text-white' : `${i < listedStep ? 'text-gray-100' : 'text-gray-400'} hover:bg-gray-700`
                }`}
              >
                {move}
              </button>
            </span>
          );
        })}
      </div>
      <button
        onClick={leave}
        title={t('nav.backToGame')}
        aria-label={t('nav.backToGame')}
        className="shrink-0 p-1 rounded text-gray-400 hover:text-white hover:bg-gray-700 transition-colors"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );

  // Row after which the variation is shown (-1: before the first row, from the starting position)
  const variationRow = listed.length > 0 ? (listedFrom === 0 ? -1 : Math.floor((listedFrom - 1 + offset) / 2)) : null;

  // The step buttons are used most: they are twice as wide as the jumps to the ends
  const navButton = (label: string, onClick: () => void, disabled: boolean, Icon: typeof ChevronLeft, wide = false) => (
    <button
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className={`${wide ? 'flex-[2]' : 'flex-1'} flex justify-center py-2 bg-gray-700 hover:bg-gray-600 disabled:opacity-40 disabled:hover:bg-gray-700 disabled:cursor-not-allowed text-white rounded-md transition-colors`}
    >
      <Icon className="w-5 h-5" />
    </button>
  );

  return (
    <div className={`bg-gray-800 rounded-lg p-3 ${className}`}>
      <div className="flex items-center gap-2 mb-2 text-sm text-gray-400">
        <h2 className="flex-1 min-w-0">
          <button
            onClick={() => setIsCollapsed(!isCollapsed)}
            aria-expanded={!isCollapsed}
            className="max-w-full inline-flex items-center gap-1 text-left hover:text-white transition-colors"
          >
            <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${isCollapsed ? '-rotate-90' : ''}`} />
            <span className="truncate">{t('nav.moves')}</span>
          </button>
        </h2>
        <span className="shrink-0 font-mono">
          {listed.length > 0 && <span className="text-glow font-sans mr-2">{t('nav.variation')}</span>}
          {`${currentMoveIndex} / ${moves.length}`}
        </span>
      </div>

      {/* Score sheet: move number | White | Black */}
      <div
        ref={listRef}
        className={`relative max-h-56 overflow-y-auto scrollbar-thin bg-gray-900 rounded-md py-1 text-sm ${isCollapsed ? 'hidden' : ''}`}
      >
        {moves.length === 0 && !hasVariation && emptyText && (
          <p className="px-3 py-2 text-gray-500">{emptyText}</p>
        )}
        {!isCollapsed && variationRow === -1 && renderVariation()}
        {/* Nothing while collapsed (the default): hundreds of buttons and icons nobody sees */}
        {!isCollapsed && rows.map(([white, black], i) => (
          <div key={i}>
            <div className={`grid grid-cols-[2.5rem_1fr_1fr] items-center gap-1 px-1 ${i % 2 ? 'bg-gray-800/40' : ''}`}>
              <span className="text-gray-500 text-right pr-1 font-mono">{firstMoveNumber + i}.</span>
              {renderMove(white)}
              {renderMove(black)}
            </div>
            {variationRow === i && renderVariation()}
          </div>
        ))}
      </div>

      <div className={`flex gap-1 ${isCollapsed ? '' : 'mt-2'}`}>
        {navButton(t('nav.first'), goToFirst, line ? line.step === 0 : !canGoBack, ChevronsLeft)}
        {navButton(t('nav.prev'), goBack, !canGoBack, ChevronLeft, true)}
        {navButton(t('nav.next'), goForward, !canGoForward, ChevronRight, true)}
        {navButton(t('nav.last'), goToLast, line ? line.step === line.moves.length : !canGoForward, ChevronsRight)}
      </div>
      {/* Leaving a variation: back to the game move it started from. Under the buttons, so it is
          there with the list collapsed too (the list's own ✕ is only seen when it is open) */}
      {(line || (hasVariation && onVariationChange)) && (
        <button
          onClick={leave}
          className="mt-1 w-full flex items-center justify-center gap-2 py-1.5 text-sm text-gray-200 hover:text-white bg-gray-700 hover:bg-gray-600 rounded-md transition-colors"
        >
          <Undo2 className="w-4 h-4" aria-hidden />
          {t('nav.backToGame')}
        </button>
      )}
      {footer}
    </div>
  );
});
