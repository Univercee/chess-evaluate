import { useEffect, useMemo, useRef, useState } from 'react';
import { Chessboard } from 'react-chessboard';
import { Chess } from 'chess.js';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { KingBadges } from '../components/KingBadges';
import { BOARD_ANIMATION_MS, NO_SELECT } from '../components/boardConfig';
import { MOVE_CLASS_META, MoveClassBadge, moveClassTextColor } from '../components/MoveClassBadge';
import { QUAKE_BOARD_BACKGROUND, QUAKE_BOARD_PROPS, QuakeContext, QuakeSquare } from '../components/QuakeBoard';
import { moveActions, moveFxContext } from '../fx/context';
import { preview } from '../sound/engine';
import { setSound, useSoundSettings } from '../sound/prefs';
import { useMoveSound } from '../sound/useMoveSound';
import { navigationIntensity, ShownMove } from '../fx/navigation';
import { usePrefersReducedMotion } from '../fx/prefs';
import { useMoveFx } from '../fx/useMoveFx';
import { t, useLanguage } from '../i18n';
import type { MoveClass } from '../review/evaluation';
import { whenPageReady } from './pageReady';
import { moveNumberLabel, startInfo } from '../startPosition';
import { FENS, GAME, OUTCOME, REVIEW, SANS, START_FEN } from './showcase';
import { FRAME_CLASS } from './ShowcasePlaceholder';
import { MoveCommentary } from '../components/MoveCommentary';

/** Pause between moves, at least; a move with long effects waits for them (and then a little more: time
 *  to read Shade's line) */
const STEP_MS = 2300;
const AFTER_EFFECTS_MS = 1500;
/** Before the first move, and on the final position before starting over */
const FIRST_MOVE_MS = 900;
const END_PAUSE_MS = 3500;
/** The board's largest size, from lg (the frame's width below, set in CSS, decides) */
const MAX_BOARD = 600;
/** Legall mates on the last move */
const NO_ARROWS: [] = [];
const BOARD_STYLE = { ...NO_SELECT, background: QUAKE_BOARD_BACKGROUND };

/** The final position, for the result badges */
const END_POSITION = new Chess(FENS[FENS.length - 1]);
/** The first move's number and color, for the move's label */
const START = startInfo(START_FEN);

/** Shade commenting on the showcase's move, as in a review (he roots against White, the side at the bottom) */
export function ShowcaseShade({ index }: { index: number }) {
  return <MoveCommentary review={REVIEW} moves={SANS} startFen={START_FEN} currentMoveIndex={index} flipped={false} />;
}

/**
 * A famous game played back on the home page with the review's move effects (src/fx/, the user's
 * pack and settings): Legall's mate, with its brilliant queen sacrifice and Black's blunder. It plays
 * while on screen and the tab is visible, once the page has loaded and gone idle, then starts over;
 * with reduced motion it waits for Play. The buttons pause, step and restart.
 */
export function ShowcaseGame({ onClassShown, onMoveShown }: { onClassShown?: (moveClass: MoveClass | null) => void; onMoveShown?: (index: number) => void }) {
  useLanguage();
  const reducedMotion = usePrefersReducedMotion();
  const frameRef = useRef<HTMLDivElement>(null);
  const [boardWidth, setBoardWidth] = useState(0);
  const [index, setIndex] = useState(0);
  // Each start over remounts the board, so it jumps back instead of sliding every piece home
  const [run, setRun] = useState(0);
  const [isPlaying, setIsPlaying] = useState(!reducedMotion);
  // Choosing to animate despite the system setting (MotionDialog, settings) starts it
  const [wasReduced, setWasReduced] = useState(reducedMotion);
  if (wasReduced !== reducedMotion) {
    setWasReduced(reducedMotion);
    if (!reducedMotion) setIsPlaying(true);
  }
  const [isOnScreen, setIsOnScreen] = useState(false);
  const [isPageVisible, setIsPageVisible] = useState(() => document.visibilityState === 'visible');
  const [isPageReady, setIsPageReady] = useState(false);

  useEffect(() => {
    let alive = true;
    whenPageReady().then(() => alive && setIsPageReady(true));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const resize = new ResizeObserver(([entry]) => setBoardWidth(Math.min(MAX_BOARD, Math.floor(entry.contentRect.width))));
    resize.observe(frame);
    const visible = new IntersectionObserver(([entry]) => setIsOnScreen(entry.isIntersecting), { threshold: 0.3 });
    visible.observe(frame);
    const onVisibility = () => setIsPageVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      resize.disconnect();
      visible.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Effects of the move shown, as on the analysis screen (a step back or a jump gets the light version)
  const shownMove = useRef<ShownMove | null>(null);
  const intensity = useMemo(() => navigationIntensity(shownMove.current, index, performance.now()), [index, run]);
  useEffect(() => {
    shownMove.current = { index, at: performance.now() };
  }, [index, run]);
  const move = index > 0 ? GAME.moves[index - 1] : null;
  const moveClass = index > 0 ? GAME.classes[index - 1] : null;
  // Silent until the visitor turns the sound on here: the game plays by itself
  const { soundHome } = useSoundSettings();
  const isAudible = soundHome && isOnScreen && isPageVisible;
  const fx = useMoveFx(
    move && boardWidth > 0 ? moveFxContext(move, moveClass, { boardWidth, flipped: false, runKey: `${run}-${index}`, intensity }) : null,
    isAudible
  );

  useMoveSound({
    game: String(run),
    ply: index,
    fen: FENS[index],
    active: isAudible,
    actions: move ? moveActions(move) : [],
    outcome: index === GAME.moves.length ? OUTCOME : undefined,
    settleMs: fx.settleMs,
    leadMs: fx.leadMs,
  });

  useEffect(() => onClassShown?.(moveClass), [moveClass, onClassShown]);
  useEffect(() => onMoveShown?.(index), [index, onMoveShown]);

  // Autoplay: the next move after a pause long enough for this one's effects; start over at the end
  const isLast = index === GAME.moves.length;
  useEffect(() => {
    if (!isPlaying || !isPageReady || !isOnScreen || !isPageVisible) return;
    const delay = index === 0 ? FIRST_MOVE_MS : isLast ? fx.settleMs + END_PAUSE_MS : Math.max(STEP_MS, fx.durationMs + AFTER_EFFECTS_MS);
    const timer = setTimeout(() => {
      if (isLast) {
        setRun((r) => r + 1);
        setIndex(0);
      } else setIndex((i) => i + 1);
    }, delay);
    return () => clearTimeout(timer);
  }, [isPlaying, isPageReady, isOnScreen, isPageVisible, index, isLast, fx.durationMs, fx.settleMs]);

  const step = (delta: number) => {
    setIsPlaying(false);
    setIndex((i) => Math.max(0, Math.min(GAME.moves.length, i + delta)));
  };
  const restart = () => {
    setRun((r) => r + 1);
    setIndex(0);
    setIsPlaying(true);
  };

  const moveLabel = move ? `${moveNumberLabel(index - 1, START)} ${move.san}` : null;
  const control = 'p-2 rounded-md bg-gray-700 hover:bg-gray-600 text-white transition-colors disabled:opacity-40 disabled:hover:bg-gray-700';

  return (
    <div className="flex flex-col items-center gap-3 w-full">
      <div ref={frameRef} className={FRAME_CLASS}>
        {boardWidth > 0 && (
          <div className="relative" style={{ width: boardWidth, height: boardWidth }}>
            <QuakeContext.Provider value={fx.tiles}>
              <Chessboard
                key={run}
                id="showcase"
                // During the move's prelude the position before it
                position={FENS[fx.leading ? index - 1 : index]}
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
            {index === GAME.moves.length && fx.settled && (
              <KingBadges
                key={run}
                board={END_POSITION}
                outcome={OUTCOME}
                boardWidth={boardWidth}
                flipped={false}
                animate={intensity === 'full'}
                afterSlide={fx.settleMs === 0}
              />
            )}
          </div>
        )}
      </div>

      {/* The move shown and its class */}
      <p className="h-7 flex items-center gap-2 text-sm" aria-live="polite">
        {moveLabel && <span className="font-mono text-white">{moveLabel}</span>}
        {moveClass && (
          <>
            <MoveClassBadge moveClass={moveClass} size={18} />
            <span style={{ color: moveClassTextColor(moveClass) }}>{t(MOVE_CLASS_META[moveClass].label)}</span>
          </>
        )}
      </p>

      <div className="flex items-center gap-2">
        <button onClick={restart} className={control} aria-label={t('landing.restart')} title={t('landing.restart')}>
          <RotateCcw className="w-4 h-4" aria-hidden />
        </button>
        <button onClick={() => step(-1)} disabled={index === 0} className={control} aria-label={t('nav.prev')} title={t('nav.prev')}>
          <ChevronLeft className="w-4 h-4" aria-hidden />
        </button>
        <button
          onClick={() => setIsPlaying((playing) => !playing)}
          className={`${control} px-4 flex items-center gap-1.5 text-sm font-medium`}
          aria-pressed={isPlaying}
        >
          {isPlaying ? <Pause className="w-4 h-4" aria-hidden /> : <Play className="w-4 h-4" aria-hidden />}
          {t(isPlaying ? 'landing.pause' : 'landing.play')}
        </button>
        <button onClick={() => step(1)} disabled={isLast} className={control} aria-label={t('nav.next')} title={t('nav.next')}>
          <ChevronRight className="w-4 h-4" aria-hidden />
        </button>
        <button
          onClick={() => {
            setSound('soundHome', !soundHome);
            if (!soundHome) preview();
          }}
          className={control}
          aria-label={t('sound.home')}
          aria-pressed={soundHome}
          title={t('sound.home')}
        >
          {soundHome ? <Volume2 className="w-4 h-4" aria-hidden /> : <VolumeX className="w-4 h-4" aria-hidden />}
        </button>
      </div>
      <p className="px-4 text-xs text-gray-500 text-center">{t('landing.gameTitle')}</p>
    </div>
  );
}
