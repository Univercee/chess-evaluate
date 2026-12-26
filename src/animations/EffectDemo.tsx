import { useEffect, useMemo, useRef, useState } from 'react';
import { Chessboard } from 'react-chessboard';
import { Check, Play } from 'lucide-react';
import { BOARD_ANIMATION_MS, NO_SELECT } from '../components/boardConfig';
import { MOVE_CLASS_META, MoveClassBadge, moveClassTextColor } from '../components/MoveClassBadge';
import type { PieceSymbol } from 'chess.js';
import { PieceIcon, pieceName } from '../components/PieceIcon';
import { demoMove, type DemoExample, type PieceState } from './demos';
import { QUAKE_BOARD_BACKGROUND, QUAKE_BOARD_PROPS, QuakeContext, QuakeSquare } from '../components/QuakeBoard';
import { moveActions, moveFxContext } from '../fx/context';
import { EFFECT_META, PACKS } from '../fx/packs';
import { matchingEffectIds } from '../fx/resolve';
import type { FxSettings } from '../fx/prefs';
import { useMoveFx } from '../fx/useMoveFx';
import { t, type TranslationKey, useLanguage } from '../i18n';
import type { MoveClass } from '../review/evaluation';
import { classCue, moveCue } from '../sound/cues';
import { whenReady } from '../sound/engine';
import { useMoveSound } from '../sound/useMoveSound';

/** The move's final position stays this long after its effects, then the board goes back */
const HOLD_MS = 1200;
const NO_ARROWS: [] = [];
/** The pieces' faint glow next to the card's name */
const PIECE_GLOW = { filter: 'drop-shadow(0 0 3px rgba(255, 255, 255, 0.28))' };
const BOARD_STYLE = { ...NO_SELECT, background: QUAKE_BOARD_BACKGROUND };
/** The page shows every effect of the classic pack, whatever the visitor chose in the settings */
const SHOW_ALL: Partial<FxSettings> = { level: 'all', pack: 'classic', disabled: [], choices: {} };

export interface EffectDemoProps {
  moveClass: MoveClass;
  /** The effect's id in EFFECT_META: its name and description */
  effect: string;
  /** The pack's effects this card leaves out */
  without?: string[];
  /** The card's own position, when the home page's game has no move for it */
  example?: DemoExample;
  /** This card is the one playing (one at a time) */
  active: boolean;
  onStart: () => void;
  onDone: () => void;
  /** Sound on (the global switch) */
  sound: boolean;
  /** Every piece the effect can play for, and whether it plays for it now */
  pieces: PieceState[];
  /** The piece chosen in the page's filter, if any */
  filterPiece: PieceSymbol | null;
  /** Choose this animation for those pieces (remove: no animation for them) */
  onChoose: (pieces: PieceSymbol[], remove: boolean) => void;
}

/** A piece's name after "for" (Russian takes the genitive) */
export const pieceFor = (piece: PieceSymbol) => t(`pieceFor.${piece}` as TranslationKey);

/** A piece's tooltip: "Knight: Crimson Eye", "Knight: no animation" */
function pieceTitle(entry: PieceState): string {
  const what = entry.state === 'used' ? t('animations.pieceUsed') : entry.state === 'none' ? t('animations.pieceNone') : t(EFFECT_META[entry.other].label);
  return `${pieceName(entry.piece)}: ${what}`;
}

/**
 * One move effect on a small board: the position before a move of the home page's game (Legall's
 * mate), and Play makes the move with its effects and sounds, as the review shows them, then goes back.
 * The board mounts once the card comes near the screen.
 */
export function EffectDemo({ moveClass, effect, without, example, active, onStart, onDone, sound, pieces, filterPiece, onChoose }: EffectDemoProps) {
  useLanguage();
  const frameRef = useRef<HTMLDivElement>(null);
  const [boardWidth, setBoardWidth] = useState(0);
  const [isNear, setIsNear] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  // Each showing of the move; each return to the position before it remounts the board (no slide back)
  const [run, setRun] = useState(0);
  const [reset, setReset] = useState(0);
  const [isAfter, setIsAfter] = useState(false);

  const { move, before, after, label: moveLabel, caption } = useMemo(() => demoMove(moveClass, example), [moveClass, example]);
  const meta = EFFECT_META[effect];

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const resize = new ResizeObserver(([entry]) => setBoardWidth(Math.floor(entry.contentRect.width)));
    resize.observe(frame);
    const near = new IntersectionObserver(([entry]) => entry.isIntersecting && setIsNear(true), { rootMargin: '200px' });
    near.observe(frame);
    return () => {
      resize.disconnect();
      near.disconnect();
    };
  }, []);

  const isShown = isAfter && active;
  const fx = useMoveFx(
    isShown && boardWidth > 0 ? moveFxContext(move, moveClass, { boardWidth, flipped: false, runKey: String(run), intensity: 'full' }) : null,
    active && sound,
    without ? { ...SHOW_ALL, disabled: without } : SHOW_ALL
  );
  useMoveSound({ game: String(reset), ply: isAfter ? 1 : 0, fen: isAfter ? after : before, active: active && sound, actions: moveActions(move), settleMs: fx.settleMs, leadMs: fx.leadMs });

  // Back to the position before the move once everything is over, or when another card starts
  useEffect(() => {
    if (!isAfter) return;
    const back = () => {
      setIsAfter(false);
      setReset((r) => r + 1);
    };
    if (!active) {
      back();
      return;
    }
    const timer = setTimeout(() => {
      back();
      onDone();
    }, Math.max(fx.settleMs, BOARD_ANIMATION_MS) + HOLD_MS);
    return () => clearTimeout(timer);
    // Timed from the showing
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAfter, active, run]);

  const start = async () => {
    onStart();
    if (sound) {
      // The first click on the page makes the sounds: wait for this move's, so it is heard whole
      setIsLoading(true);
      // The sounds of every effect the card plays (its own and the pack's others for this move)
      const effects = matchingEffectIds(PACKS.classic, moveFxContext(move, moveClass, { boardWidth, flipped: false, runKey: '', intensity: 'full' }));
      const sounds = effects.filter((id) => !without?.includes(id)).flatMap((id) => (EFFECT_META[id]?.sounds ?? []).map((s) => s.cue));
      const cues = [moveCue(moveActions(move)), classCue(moveClass, 'full'), ...sounds];
      await whenReady(cues.filter((cue) => cue !== null));
      setIsLoading(false);
    }
    setRun((r) => r + 1);
    setIsAfter(true);
  };

  const filterState = filterPiece ? pieces.find((entry) => entry.piece === filterPiece) : undefined;
  const usedForAll = pieces.every((entry) => entry.state === 'used');
  /** A choice toggle: equal width, its label centered and wrapping the same way on every card */
  const toggle = (pressed: boolean) =>
    `w-full inline-flex items-center justify-center gap-1.5 min-h-10 px-2 py-1.5 rounded-lg border text-sm leading-tight text-center transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
      pressed ? 'border-glow bg-gray-700 text-white' : 'border-gray-600 text-gray-200 enabled:hover:bg-gray-700'
    }`;

  const isBusy = isLoading || isShown;

  return (
    <article data-demo={effect} className="bg-gray-800/70 border border-gray-700/60 rounded-xl flex flex-col gap-5">
      {/* The board spans the card edge to edge, at its top; the blunder's barrier rises past it,
          over the card's top and right edges */}
      <div className="w-full">
        {/* Square reserved before the board is measured, so nothing below shifts (CLS) */}
        <div ref={frameRef} className="w-full aspect-square">
          {isNear && boardWidth > 0 && (
            <div className="relative" style={{ width: boardWidth, height: boardWidth }}>
              <QuakeContext.Provider value={fx.tiles}>
                <Chessboard
                  key={reset}
                  id={`demo-${effect}`}
                  // During the move's prelude the position before it
                  position={isAfter && !fx.leading ? after : before}
                  boardWidth={boardWidth}
                  animationDuration={BOARD_ANIMATION_MS}
                  arePiecesDraggable={false}
                  customArrows={NO_ARROWS}
                  customSquareStyles={fx.squareStyles}
                  customSquare={QuakeSquare as any}
                  {...QUAKE_BOARD_PROPS}
                  customBoardStyle={BOARD_STYLE}
                />
              </QuakeContext.Provider>
              {fx.overlay}
            </div>
          )}
        </div>
      </div>

      <div className="flex-1 flex flex-col gap-3 px-5 pb-5">
        {/* The animation's name (the same in every language), then the class of move it plays for */}
        <div>
          {/* The name, and at the right edge the pieces whose moves of that class get it (named for screen
              readers), level with its first line: a long name wraps in the room left, the pieces stay put */}
          <div className="flex items-start gap-3">
            <h2 className="min-w-0 flex-1 break-words text-2xl font-display font-bold tracking-wide text-white">{t(meta.label)}</h2>
            <ul className="mt-[3px] flex shrink-0 items-center" aria-label={t('animations.pieces')}>
              {/* Close together, overlapping a little, each with a faint white glow (a still filter:
                  nothing here animates) */}
              {/* Bright where this animation plays now, dimmed where another one or none does */}
              {pieces.map((entry) => (
                <li key={entry.piece} data-piece-state={entry.state} className={`-ml-1.5 first:ml-0 ${entry.state === 'used' ? '' : 'opacity-35'}`}>
                  <PieceIcon piece={entry.piece} size={26} style={PIECE_GLOW} title={pieceTitle(entry)} />
                </li>
              ))}
            </ul>
          </div>
          <p className="mt-1.5 flex items-center gap-2 text-sm font-semibold" style={{ color: moveClassTextColor(moveClass) }}>
            <MoveClassBadge moveClass={moveClass} size={20} animated={isShown} />
            {t(MOVE_CLASS_META[moveClass].label)}
          </p>
        </div>
        <p className="text-xs text-gray-500">
          <span className="font-mono text-gray-300">{moveLabel}</span> · {t(caption)}
        </p>
        {meta.credit && (
          <p className="-mt-2 text-xs text-gray-500">
            {t('animations.voice')}: {meta.credit}
          </p>
        )}
        {/* The same layout on every card and in every language: Play across the card, then two toggles
            of equal width whose labels don't change with their state (pressed: it plays there) */}
        <div className="mt-auto pt-1 flex flex-col gap-2">
          <button
            onClick={start}
            disabled={isBusy}
            className="w-full inline-flex items-center justify-center gap-2 min-h-10 px-4 py-2 rounded-lg bg-steel-blue hover:bg-steel-blue-dark text-white text-sm font-semibold transition-colors disabled:opacity-50 disabled:hover:bg-steel-blue"
          >
            <Play className="w-4 h-4" aria-hidden />
            {t('animations.play')}
          </button>
          {/* Which moves get it: the piece from the filter, or every piece it can play for */}
          <p className="mt-1 text-xs text-gray-400" id={`use-${effect}`}>
            {t('animations.useIn')}
          </p>
          <div className="grid grid-cols-2 gap-2" role="group" aria-labelledby={`use-${effect}`}>
            <button
              onClick={() => filterState && onChoose([filterState.piece], filterState.state === 'used')}
              disabled={!filterState}
              aria-pressed={filterState?.state === 'used'}
              title={!filterState ? t('animations.chooseHint') : filterState.state === 'used' ? t('animations.pressedHint') : undefined}
              className={toggle(filterState?.state === 'used')}
            >
              {filterState?.state === 'used' && <Check className="w-4 h-4 shrink-0" aria-hidden />}
              {filterState ? t('animations.forPiece').replace('{piece}', pieceFor(filterState.piece)) : t('animations.forAnyPiece')}
            </button>
            <button
              onClick={() => onChoose(
                pieces.map((entry) => entry.piece),
                usedForAll
              )}
              aria-pressed={usedForAll}
              title={usedForAll ? t('animations.pressedHint') : undefined}
              className={toggle(usedForAll)}
            >
              {usedForAll && <Check className="w-4 h-4 shrink-0" aria-hidden />}
              {t('animations.forAll')}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
