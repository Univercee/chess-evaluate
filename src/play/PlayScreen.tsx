import { CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import { Chessboard } from 'react-chessboard';
import { ArrowUpDown, Flag, RotateCcw, Search } from 'lucide-react';
import { Chess, Color, Square } from 'chess.js';
import { BoardArrows } from '../components/BoardArrows';
import { buildLine, GameLine, isThreefold } from '../gameLine';
import { useStableCallback } from '../hooks/useStableCallback';
import { useNavigate } from 'react-router-dom';
import { EvaluationBar } from '../components/EvaluationBar';
import { BOARD_ANIMATION_MS } from '../components/boardConfig';
import { useTapToMove } from '../board/useTapToMove';
import { KingBadges } from '../components/KingBadges';
import { formatClock } from '../importers/clocks';
import { GameOutcome, outcomeFromResult } from '../outcome';
import { MoveNavigator } from '../components/MoveNavigator';
import { PlayerBar, PlayerInfo } from '../components/PlayerBar';
import { PrincipalVariations } from '../components/PrincipalVariations';
import { DEFAULT_ENGINE_ID, getEngine } from '../engines';
import { GameResult, getGameResult } from '../gameResult';
import { useBoardWidth } from '../hooks/useBoardWidth';
import { useDisplayedScore } from '../hooks/useDisplayedScore';
import { usePersistentState } from '../hooks/usePersistentState';
import { useStockfish } from '../hooks/useStockfish';
import { t, TranslationKey } from '../i18n';
import { ImportedGameData } from '../importers/types';
import { withLang } from '../routing';
import type { OpenGameState } from '../App';
import { BOT_LEVELS, BotLevel, DEFAULT_BOT_LEVEL, useBot } from './useBot';
import {
  addMove,
  canMate,
  ColorChoice,
  Mode,
  newGame,
  opponent,
  pgnClock,
  PlayGame,
  sideToMoveAfter,
  TIME_CONTROLS,
  timeControlLabel,
} from './game';
import { goal } from '../analytics';
import { SoundSwitch } from '../components/SoundSwitch';
import { moveActions } from '../fx/context';
import { END_AFTER_MOVE_MS, endCue } from '../sound/cues';
import { play } from '../sound/engine';
import { useSoundSettings } from '../sound/prefs';
import { useMoveSound } from '../sound/useMoveSound';

/** The bot never answers faster than this, so its move is visible as a reply */
const MIN_BOT_DELAY_MS = 400;

const BOARD_STYLE = { borderRadius: '4px', boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5)' };

/** Time left (ms) right now, for a clock that had `left` when it started running at `since` */
const timeLeft = (left: number, since: number | null) => Math.max(0, left - (since === null ? 0 : Date.now() - since));

interface TickingPlayerBarProps {
  player: PlayerInfo;
  /** Time left (ms) when the turn started; null without a clock */
  left: number | null;
  since: number | null;
  isActive: boolean;
}

/** A player's row with their clock. It ticks by itself: the screen used to re-render 10 times a second */
function TickingPlayerBar({ player, left, since, isActive }: TickingPlayerBarProps) {
  const text = left === null ? null : formatClock(timeLeft(left, since) / 1000);
  const [, setShown] = useState(text);
  useEffect(() => {
    if (left === null || since === null) return;
    // Re-renders only when the text changes
    const timer = setInterval(() => setShown(formatClock(timeLeft(left, since) / 1000)), 100);
    return () => clearInterval(timer);
  }, [left, since]);
  return <PlayerBar player={player} clock={text} isActive={isActive} />;
}

const botLabel = (level: BotLevel) => `${level.approximate ? '~' : ''}${level.elo}`;

/**
 * Play screen: a game against Stockfish at a chosen strength, or against yourself (both sides on
 * one board). Engine hints are off by default; a finished game can be opened on the analysis screen.
 */
export function PlayScreen({ hidden = false }: { hidden?: boolean }) {
  const navigate = useNavigate();
  const boardWidth = useBoardWidth();

  // Settings for the next game (the current one keeps its own)
  const [mode, setMode] = usePersistentState<Mode>('playMode', 'bot');
  const [level, setLevel] = usePersistentState('botLevel', DEFAULT_BOT_LEVEL);
  const [colorChoice, setColorChoice] = usePersistentState<ColorChoice>('botColor', 'w');
  const [timeControlIndex, setTimeControlIndex] = usePersistentState('playTimeControl', 0);
  const timeControl = TIME_CONTROLS[timeControlIndex] ?? null;
  const [showHints, setShowHints] = usePersistentState('playHints', false);
  const [showArrow, setShowArrow] = usePersistentState('showBestMoveArrow', true);
  const [engineId, setEngineId] = usePersistentState('engine', DEFAULT_ENGINE_ID);
  const [isFlipped, setIsFlipped] = useState(false);

  const [game, setGame] = useState<PlayGame>(() => newGame(0, mode, colorChoice, level, timeControl));
  // Position shown (number of moves); follows every new move
  const [viewIndex, setViewIndex] = useState(0);
  useEffect(() => setViewIndex(game.moves.length), [game.moves.length, game.id]);

  // The bot always uses the default engine: it supports UCI_Elo (the legacy build doesn't)
  const bot = useBot(getEngine(DEFAULT_ENGINE_ID).url);
  const levelConfig = BOT_LEVELS[game.level] ?? BOT_LEVELS[DEFAULT_BOT_LEVEL];

  // The game's positions; a new move plays only itself (src/gameLine.ts)
  const lastLine = useRef<GameLine>();
  const line = useMemo(() => buildLine(game.moves, undefined, lastLine.current), [game.moves]);
  useEffect(() => {
    lastLine.current = line;
  }, [line]);
  const shownPly = Math.min(viewIndex, game.moves.length);
  const full = useMemo(() => new Chess(line.fens[line.fens.length - 1]), [line]);
  const fen = line.fens[shownPly];
  const position = useMemo(() => new Chess(fen), [fen]);
  const isAtEnd = viewIndex === game.moves.length;

  const result: GameResult | null = useMemo(() => {
    if (game.resigned) {
      return {
        score: game.resigned === 'w' ? '0-1' : '1-0',
        message: game.resigned === 'w' ? 'play.whiteResigned' : 'play.blackResigned',
      };
    }
    if (game.flagged) {
      // Out of time loses, unless the opponent couldn't mate anyway
      if (!canMate(full, opponent(game.flagged))) return { score: '1/2-1/2', message: 'play.timeoutDraw' };
      return {
        score: game.flagged === 'w' ? '0-1' : '1-0',
        message: game.flagged === 'w' ? 'play.whiteTimeout' : 'play.blackTimeout',
      };
    }
    return getGameResult(full, isThreefold(line, line.moves.length));
  }, [full, line, game.resigned, game.flagged]);
  // Result shown on the board only at the final position
  const pastResult = useMemo(() => getGameResult(position, isThreefold(line, shownPly)), [position, line, shownPly]);
  const shownResult = isAtEnd ? result : pastResult;

  // How the game ended, for the badges on the kings
  const outcome: GameOutcome | undefined = useMemo(() => {
    if (game.resigned) return { winner: opponent(game.resigned), termination: 'resignation' };
    if (game.flagged && result) {
      return result.score === '1/2-1/2'
        ? { winner: null, termination: 'insufficient' }
        : { winner: opponent(game.flagged), termination: 'timeout' };
    }
    return result ? outcomeFromResult(result) : undefined;
  }, [game.resigned, game.flagged, result]);
  const shownOutcome = isAtEnd ? outcome : shownResult ? outcomeFromResult(shownResult) : undefined;

  // Flags the side to move when its time runs out (the clocks tick in their own component)
  const isClockRunning = !!game.timeControl && game.turnStart !== null && !result;
  useEffect(() => {
    if (!isClockRunning || game.turnStart === null) return;
    const side = sideToMoveAfter(game.moves);
    const { turnStart, moves } = game;
    const left = game.clocks[side] - (Date.now() - turnStart);
    const timer = setTimeout(() => {
      setGame((g) => {
        // The turn this timer was set for, still running
        if (g.turnStart !== turnStart || g.moves !== moves || g.flagged || g.resigned) return g;
        return { ...g, flagged: side, clocks: { ...g.clocks, [side]: 0 }, turnStart: null };
      });
    }, Math.max(0, left) + 5); // timers may fire a little early
    return () => clearTimeout(timer);
  }, [isClockRunning, game.turnStart, game.moves, game.clocks]);
  /** When a side's clock started running, null while it doesn't */
  const runningSince = (color: Color) => (isClockRunning && sideToMoveAfter(game.moves) === color ? game.turnStart : null);

  const isBotTurn = game.mode === 'bot' && !result && full.turn() !== game.playerColor;

  // Analytics: a game counts as started with its first move, and once as ended with its result
  const trackedStart = useRef(-1);
  const trackedEnd = useRef(-1);
  useEffect(() => {
    if (game.moves.length > 0 && trackedStart.current !== game.id) {
      trackedStart.current = game.id;
      goal('play_start', {
        mode: game.mode,
        ...(game.mode === 'bot' ? { level: botLabel(BOT_LEVELS[game.level] ?? BOT_LEVELS[DEFAULT_BOT_LEVEL]) } : {}),
        clock: timeControlLabel(game.timeControl),
      });
    }
    if (result && trackedEnd.current !== game.id) {
      trackedEnd.current = game.id;
      goal('play_end', { mode: game.mode, result: result.score });
    }
  }, [game.id, game.moves.length, game.mode, game.level, game.timeControl, result]);

  // The bot replies whenever it is its turn
  useEffect(() => {
    if (!isBotTurn || !bot.isReady) return;
    let cancelled = false;
    const { id } = game;
    const uciMoves = line.moves.map((m) => m.from + m.to + (m.promotion ?? ''));
    const started = Date.now();
    // With a clock, the bot spends at most a fortieth of its remaining time
    const movetime = game.timeControl
      ? Math.min(levelConfig.movetime, Math.max(100, timeLeft(game.clocks[opponent(game.playerColor)], game.turnStart) / 40))
      : levelConfig.movetime;
    bot.think(uciMoves, { ...levelConfig, movetime }).then(async (uci) => {
      if (cancelled || !uci) return;
      const wait = MIN_BOT_DELAY_MS - (Date.now() - started);
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      if (cancelled) return;
      let san: string;
      try {
        san = new Chess(full.fen()).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
      } catch {
        return;
      }
      setGame((g) => (g.id === id && g.moves.length === uciMoves.length && !g.flagged ? addMove(g, san) : g));
    });
    return () => {
      cancelled = true;
      bot.stop();
    };
    // `full` follows game.moves; levelConfig follows game.level
  }, [isBotTurn, bot.isReady, game.id, game.moves, bot.think, bot.stop]);

  // Optional engine hints: evaluation bar, best-move arrow and lines (no worker while off)
  const engine = getEngine(engineId);
  const hints = useStockfish(showHints ? engine.url : null);
  useEffect(() => {
    if (!showHints || hints.isLoading || hints.error) return;
    if (shownResult) {
      hints.cancel(fen);
      return;
    }
    const timer = setTimeout(() => hints.analyze(fen, 15, 2000), 100);
    return () => clearTimeout(timer);
  }, [showHints, fen, shownResult, hints.isLoading, hints.error, hints.analyze, hints.cancel]);
  const displayedScore = useDisplayedScore(hints.analysis, fen);
  const bestMove =
    showHints && showArrow && hints.analysis.fen === fen
      ? hints.analysis.lines[0]?.moves[0] ?? hints.analysis.bestMove
      : null;
  const arrows = useMemo(
    () => (bestMove ? [{ from: bestMove.slice(0, 2), to: bestMove.slice(2, 4), color: '#22c55e' }] : []),
    [bestMove]
  );

  const startNewGame = () => {
    bot.newGame();
    setGame((g) => newGame(g.id + 1, mode, colorChoice, level, timeControl));
  };

  // A move on the board. Against the bot: only your own, at the latest position. Against yourself:
  // from the shown position, dropping any later moves (that's how moves are taken back), except with
  // a clock, where moves are only made at the latest position
  const canMove = !result && !(game.mode === 'bot' && (!isAtEnd || full.turn() !== game.playerColor)) && !(game.timeControl && !isAtEnd);
  const onPieceDrop = (from: string, to: string) => {
    if (!canMove) return false;
    try {
      const move = new Chess(fen).move({ from, to, promotion: 'q' });
      setGame((g) =>
        g.timeControl ? addMove(g, move.san) : { ...g, moves: [...g.moves.slice(0, viewIndex), move.san] }
      );
      return true;
    } catch {
      return false;
    }
  };

  // A move also in two taps or clicks (piece, then square), only when a move can be made now
  const tapMove = useTapToMove(fen, canMove, onPieceDrop);

  // Sounds: the moves, and the end of the game once per game, however it came
  const isAudible = useSoundSettings().soundOn && !hidden;
  const dropped = useRef(false);
  const lastMove = line.moves[shownPly - 1];
  useMoveSound({
    game: String(game.id),
    ply: shownPly,
    fen,
    active: isAudible,
    actions: lastMove ? moveActions(lastMove) : [],
    dropped,
  });
  const endShown = useRef(-1);
  useEffect(() => {
    if (shownOutcome) endShown.current = game.id;
  }, [shownOutcome, game.id]);
  const endHeard = useRef(-1);
  useEffect(() => {
    if (!outcome || endHeard.current === game.id) return;
    endHeard.current = game.id;
    if (!isAudible) return;
    // After the last move's own sound; a resignation or the clock sounds at once
    const delayMs = game.resigned || game.flagged ? 0 : BOARD_ANIMATION_MS + END_AFTER_MOVE_MS;
    play(endCue(outcome, game.mode === 'bot' ? game.playerColor : undefined), { delayMs });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outcome, game.id]);

  // The board re-renders only when something on it changes (not with hints or settings): its
  // handlers are stable and the arrow is drawn apart
  const onDrop = useStableCallback((from: string, to: string) => {
    dropped.current = onPieceDrop(from, to);
    return dropped.current;
  });
  const onSquareClick = useStableCallback((square: Square) => tapMove.onSquareClick(square));
  const onPieceDragBegin = useStableCallback(tapMove.onPieceDragBegin);
  const onPieceDragEnd = useStableCallback(tapMove.onPieceDragEnd);

  // Take back: against the bot, back to your previous turn (your move and its reply)
  const undoCount = game.mode === 'bot' ? (full.turn() === game.playerColor ? 2 : 1) : 1;
  // Against the bot as Black, its first move stays
  const minMoves = game.mode === 'bot' && game.playerColor === 'b' ? 1 : 0;
  // No taking back with a clock
  const canUndo =
    !game.resigned && !game.timeControl && game.moves.length - undoCount >= minMoves && game.moves.length > 0;
  const undo = () => {
    bot.stop();
    setGame((g) => ({ ...g, moves: g.moves.slice(0, g.moves.length - undoCount) }));
  };

  const resign = () => {
    const side = game.mode === 'bot' ? game.playerColor : full.turn();
    bot.stop();
    setGame((g) => ({ ...g, resigned: side, turnStart: null }));
  };

  // Players: you and the bot, or just the two colors when playing yourself
  const botName = `Stockfish ${botLabel(levelConfig)}`;
  const players: Record<Color, PlayerInfo> =
    game.mode === 'bot'
      ? {
          [game.playerColor]: { color: game.playerColor, username: t('play.you') },
          [game.playerColor === 'w' ? 'b' : 'w']: { color: game.playerColor === 'w' ? 'b' : 'w', username: botName },
        } as Record<Color, PlayerInfo>
      : { w: { color: 'w' }, b: { color: 'b' } };

  // Open the game on the analysis screen, from your side
  const analyze = () => {
    // Replayed with each move's clock as a %clk comment, so the analysis screen shows the clocks
    const chess = new Chess();
    game.moves.forEach((move, i) => {
      chess.move(move);
      const clock = game.clockAfterPly[i];
      if (clock !== undefined) chess.setComment(`[%clk ${pgnClock(clock)}]`);
    });
    if (game.timeControl) chess.setHeader('TimeControl', `${game.timeControl.base}+${game.timeControl.inc}`);
    const white = players.w.username ?? t('player.white');
    const black = players.b.username ?? t('player.black');
    chess.setHeader('Event', t(game.mode === 'bot' ? 'play.vsBot' : 'play.vsSelf'));
    chess.setHeader('White', white);
    chess.setHeader('Black', black);
    chess.setHeader('Result', result?.score ?? '*');
    const importGame: ImportedGameData = {
      platform: 'local',
      pgn: chess.pgn(),
      white: { name: white },
      black: { name: black },
      endTime: Date.now(),
      winner: outcome ? outcome.winner : undefined,
      termination: outcome?.termination,
    };
    const state: OpenGameState = {
      importGame,
      searchedPlayer: '',
      summary: game.mode === 'bot' ? `${t('play.vsBot')} · ${botName}` : t('play.vsSelf'),
      perspective: game.mode === 'bot' ? game.playerColor : 'w',
    };
    navigate(withLang('/analysis'), { state });
  };

  // Board orientation: your side at the bottom against the bot; the flip button inverts it
  const boardFlipped = (game.mode === 'bot' && game.playerColor === 'b') !== isFlipped;
  const [topPlayer, bottomPlayer] = boardFlipped ? [players.w, players.b] : [players.b, players.w];
  const sideToMove = fen.split(' ')[1] as Color;

  const status: string = result
    ? t(result.message)
    : game.mode === 'bot'
      ? isBotTurn
        ? t('play.botThinking')
        : t('play.yourMove')
      : t(full.turn() === 'w' ? 'play.whiteToMove' : 'play.blackToMove');

  const segmented = (active: boolean) =>
    `flex-1 px-2 py-1 rounded text-sm font-medium transition-colors ${
      active ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white'
    }`;

  const isOver = !!result;
  const chessboard = useMemo(
    () => (
      <Chessboard
        position={fen}
        animationDuration={BOARD_ANIMATION_MS}
        boardWidth={boardWidth}
        boardOrientation={boardFlipped ? 'black' : 'white'}
        // Declared parameters: the board checks onPieceDrop.length and moves the piece by itself when it's 0
        onPieceDrop={(from, to) => onDrop(from, to)}
        onSquareClick={onSquareClick}
        onPieceDragBegin={onPieceDragBegin}
        onPieceDragEnd={onPieceDragEnd}
        customSquareStyles={tapMove.squareStyles}
        arePiecesDraggable={!isOver}
        customBoardStyle={BOARD_STYLE}
      />
    ),
    [fen, boardWidth, boardFlipped, tapMove.squareStyles, isOver, onDrop, onSquareClick, onPieceDragBegin, onPieceDragEnd]
  );

  const renderPlayer = (player: PlayerInfo) => (
    <div className="pl-12" style={{ width: `${boardWidth + 48}px` }}>
      <TickingPlayerBar
        player={player}
        left={game.timeControl ? game.clocks[player.color] : null}
        since={runningSince(player.color)}
        isActive={!result && sideToMoveAfter(game.moves) === player.color}
      />
    </div>
  );

  return (
    <div className={hidden ? 'hidden' : 'w-full'}>
      {/* Same layout as the analysis screen: board centered, sidebar on the right from xl */}
      <div className="w-full grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_auto_minmax(18rem,1fr)] gap-4 xl:gap-6 justify-items-center items-start">
        <div className="flex flex-col gap-2 xl:col-start-2 min-[728px]:pr-12">
          {renderPlayer(topPlayer)}
          <div className="flex gap-2 items-stretch">
            {/* The bar's column stays when hints are off, so the board doesn't move */}
            <div className={showHints ? '' : 'invisible'} aria-hidden={!showHints}>
              <EvaluationBar
                score={displayedScore?.score ?? null}
                height={boardWidth}
                currentMove={displayedScore?.turn ?? sideToMove}
                result={shownResult?.score}
                flipped={boardFlipped}
              />
            </div>
            <div className="relative" style={{ width: `${boardWidth}px`, height: `${boardWidth}px` }}>
              {chessboard}
              {arrows.length > 0 && <BoardArrows arrows={arrows} boardWidth={boardWidth} flipped={boardFlipped} />}
              {shownOutcome && (
                <KingBadges
                  key={`${game.id}-${fen}`}
                  board={position}
                  outcome={shownOutcome}
                  boardWidth={boardWidth}
                  flipped={boardFlipped}
                  // Once, when the game ends; not again when looking back through it
                  animate={endShown.current !== game.id}
                  afterSlide={!game.resigned && !game.flagged}
                />
              )}
              {bot.error && game.mode === 'bot' && (
                <div className="absolute top-2 right-2 bg-red-800/90 text-white px-3 py-1 rounded-lg text-sm">
                  ⚠️ {t('play.botError')}
                </div>
              )}
            </div>
          </div>
          {renderPlayer(bottomPlayer)}
        </div>

        <aside
          className="flex flex-col gap-3 w-(--sidebar-width) min-[728px]:w-(--board-width) xl:w-72 xl:justify-self-start xl:mt-10"
          style={{ '--sidebar-width': `${boardWidth + 48}px`, '--board-width': `${boardWidth}px` } as CSSProperties}
        >
          {/* Settings of the next game */}
          <section className="bg-gray-800 rounded-lg p-3 flex flex-col gap-2">
            <h2 className="text-sm text-gray-400">{t('play.settings')}</h2>
            <div className="flex gap-1 p-1 bg-gray-900 rounded-md" role="tablist">
              {(['bot', 'self'] as const).map((m) => (
                <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={segmented(mode === m)}>
                  {t(m === 'bot' ? 'play.vsBot' : 'play.vsSelf')}
                </button>
              ))}
            </div>
            {mode === 'bot' && (
              <>
                <span className="text-xs text-gray-400">{t('play.strength')}</span>
                <div className="grid grid-cols-3 gap-1 p-1 bg-gray-900 rounded-md" role="group" aria-label={t('play.strength')}>
                  {BOT_LEVELS.map((l, i) => (
                    <button
                      key={l.elo}
                      aria-pressed={level === i}
                      onClick={() => setLevel(i)}
                      title={l.approximate ? t('play.approximateElo') : undefined}
                      className={`${segmented(level === i)} tabular-nums`}
                    >
                      {botLabel(l)}
                    </button>
                  ))}
                </div>
                <span className="text-xs text-gray-400">{t('play.color')}</span>
                <div className="flex gap-1 p-1 bg-gray-900 rounded-md" role="group" aria-label={t('play.color')}>
                  {(['w', 'random', 'b'] as const).map((c) => (
                    <button key={c} aria-pressed={colorChoice === c} onClick={() => setColorChoice(c)} className={segmented(colorChoice === c)}>
                      {t(c === 'w' ? 'player.white' : c === 'b' ? 'player.black' : 'play.random')}
                    </button>
                  ))}
                </div>
              </>
            )}
            <span className="text-xs text-gray-400">{t('play.timeControl')}</span>
            <div className="grid grid-cols-4 gap-1 p-1 bg-gray-900 rounded-md" role="group" aria-label={t('play.timeControl')}>
              {TIME_CONTROLS.map((tc, i) => (
                <button
                  key={i}
                  aria-pressed={timeControlIndex === i}
                  onClick={() => setTimeControlIndex(i)}
                  title={tc ? undefined : t('play.unlimited')}
                  className={`${segmented(timeControlIndex === i)} tabular-nums`}
                >
                  {timeControlLabel(tc)}
                </button>
              ))}
            </div>
            <button
              onClick={startNewGame}
              className="w-full py-2 bg-steel-blue hover:bg-steel-blue-dark text-white rounded-md font-medium transition-colors"
            >
              {t('play.newGame')}
            </button>
          </section>

          {/* Current game: status and actions */}
          <section className="bg-gray-800 rounded-lg p-3 flex flex-col gap-2">
            <p className={`text-sm font-semibold ${result ? 'text-glow' : 'text-white'}`} aria-live="polite">
              {status}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={undo}
                disabled={!canUndo}
                className="flex items-center justify-center gap-1.5 py-1.5 text-sm bg-gray-700 hover:bg-gray-600 disabled:opacity-40 disabled:hover:bg-gray-700 text-white rounded-md transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                {t('play.undo')}
              </button>
              <button
                onClick={resign}
                disabled={!!result || game.moves.length === 0}
                className="flex items-center justify-center gap-1.5 py-1.5 text-sm bg-gray-700 hover:bg-gray-600 disabled:opacity-40 disabled:hover:bg-gray-700 text-white rounded-md transition-colors"
              >
                <Flag className="w-4 h-4" />
                {t('play.resign')}
              </button>
            </div>
            <button
              onClick={analyze}
              disabled={game.moves.length === 0}
              className={`flex items-center justify-center gap-1.5 py-2 text-sm rounded-md font-medium transition-colors disabled:opacity-40 ${
                result ? 'bg-steel-blue hover:bg-steel-blue-dark text-white' : 'bg-gray-700 hover:bg-gray-600 text-white'
              }`}
            >
              <Search className="w-4 h-4" />
              {t('play.analyze')}
            </button>
          </section>

          <MoveNavigator
            moves={game.moves}
            currentMoveIndex={viewIndex}
            onMoveChange={setViewIndex}
            emptyText={t('nav.emptyFreePlay')}
          />

          {/* Hints switch; the engine only runs while it is on */}
          <button
            role="switch"
            aria-checked={showHints}
            onClick={() => setShowHints(!showHints)}
            className="w-full flex items-center justify-between gap-2 px-3 py-1 text-sm text-gray-300 hover:text-white group"
          >
            <span>{t('play.showHints')}</span>
            <span className={`relative shrink-0 w-7 h-3.5 rounded-full transition-colors ${showHints ? 'bg-steel-blue' : 'bg-gray-600 group-hover:bg-gray-500'}`}>
              <span
                className={`absolute top-0.5 left-0.5 w-2.5 h-2.5 rounded-full bg-white transition-transform ${showHints ? 'translate-x-3.5' : ''}`}
              />
            </span>
          </button>
          <SoundSwitch />
          {showHints && (
            <PrincipalVariations
              analysis={hints.analysis}
              fen={fen}
              gameOver={shownResult && t(shownResult.message as TranslationKey)}
              showArrow={showArrow}
              onShowArrowChange={setShowArrow}
              engineId={engine.id}
              onEngineChange={setEngineId}
              isEngineLoading={hints.isLoading}
            />
          )}

          <button
            onClick={() => setIsFlipped((flipped) => !flipped)}
            aria-pressed={isFlipped}
            className="w-full flex items-center justify-center gap-2 px-5 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg font-medium transition-colors"
          >
            <ArrowUpDown className="w-4 h-4" />
            {t('game.flipBoard')}
          </button>
        </aside>
      </div>
    </div>
  );
}
