import { useState, useCallback, useMemo, useEffect, useRef, CSSProperties } from 'react';
import { buildLine, continueLine, isThreefold } from './gameLine';
import { useStableCallback } from './hooks/useStableCallback';
import { useBoardWidth } from './hooks/useBoardWidth';
import { goal } from './analytics';
import { BOARD_ANIMATION_MS } from './components/boardConfig';
import { colorAt, startInfo } from './startPosition';
import { KingBadges } from './components/KingBadges';
import { QUAKE_BOARD_BACKGROUND, QUAKE_BOARD_PROPS, QuakeContext, QuakeSquare } from './components/QuakeBoard';
import { GameOutcome, outcomeFromResult } from './outcome';
import { Chessboard } from 'react-chessboard';
import { ArrowUpDown } from 'lucide-react';
import { Chess, Color, Square } from 'chess.js';
import { BoardArrow, BoardArrows } from './components/BoardArrows';
import { EvaluationBar } from './components/EvaluationBar';
import { useDisplayedScore } from './hooks/useDisplayedScore';
import { GameImporter, ImportedPlayers } from './components/GameImporter';
import { PreparedGame, prepareImportedGame } from './importers/prepareGame';
import { ImportedGameData } from './importers/types';
import { useLocation, useNavigate } from 'react-router-dom';
import { PlayerBar, PlayerInfo } from './components/PlayerBar';
import { MoveNavigator } from './components/MoveNavigator';
import { PrincipalVariations } from './components/PrincipalVariations';
import { GameReviewPanel } from './components/GameReviewPanel';
import { ERROR_CLASSES, MOVE_CLASS_META } from './components/MoveClassBadge';
import { moveActions, moveFxContext } from './fx/context';
import { useSoundSettings } from './sound/prefs';
import { useMoveSound } from './sound/useMoveSound';
import { navigationIntensity, ShownMove } from './fx/navigation';
import { useMoveFx } from './fx/useMoveFx';
import { mergeSquareStyles, useTapToMove } from './board/useTapToMove';
import { SoundSwitch } from './components/SoundSwitch';
import { MoveFxSwitch } from './components/MoveFxSwitch';
import { EvalGraph } from './components/EvalGraph';
import { clockAt, formatClock, GameClocks } from './importers/clocks';
import { hasCachedReview, useGameReview } from './review/useGameReview';
import { GameResult, getGameResult } from './gameResult';
import { useStockfish } from './hooks/useStockfish';
import { usePersistentState } from './hooks/usePersistentState';
import { DEFAULT_ENGINE_ID, getEngine } from './engines';
import { t, useLanguage } from './i18n';

// No game loaded: show piece colors and translated side names
const DEFAULT_PLAYERS: { white: PlayerInfo; black: PlayerInfo } = {
  white: { color: 'w' },
  black: { color: 'b' },
};

// Constant props of the board, so it isn't re-rendered for nothing
const EMPTY_POSITION = {};
const NO_MOVES: string[] = [];
const BOARD_STYLE = {
  borderRadius: '4px',
  boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5)',
  background: QUAKE_BOARD_BACKGROUND,
};

/** Navigation state that opens a game on the analysis screen (sent by the profile screen) */
export interface OpenGameState {
  importGame: ImportedGameData;
  searchedPlayer: string;
  /** Shown in the collapsed importer panel */
  summary: string;
  /** Side to show at the bottom when `searchedPlayer` doesn't identify one (games played here) */
  perspective?: 'w' | 'b';
}

interface AppProps {
  /** Another screen is shown: the analysis stays mounted (game, review, engine) but hidden */
  hidden?: boolean;
}

/** Analysis screen: an imported game on the board, its evaluation, review and the sidebar */
function App({ hidden = false }: AppProps) {
  // Re-render the whole tree with new strings when the language changes
  useLanguage();
  const boardWidth = useBoardWidth();

  // Imported game state
  const [importedGame, setImportedGame] = useState<Chess | null>(null);
  const [importedMoves, setImportedMoves] = useState<string[]>(NO_MOVES);
  // Starting position of the imported game when it isn't the standard one (FEN import, PGN FEN header)
  const [importedStartFen, setImportedStartFen] = useState<string | undefined>(undefined);
  const [currentMoveIndex, setCurrentMoveIndex] = useState(0);
  const [importedPlayers, setImportedPlayers] = useState<ImportedPlayers | null>(null);
  // Time left after each game move, when the PGN records it
  const [importedClocks, setImportedClocks] = useState<GameClocks | null>(null);
  // How the imported game ended (time, resignation… when the final position doesn't show it)
  const [importedOutcome, setImportedOutcome] = useState<GameOutcome | undefined>(undefined);
  // User's own moves (SAN) played on the board from the imported position at currentMoveIndex
  const [variation, setVariation] = useState<string[]>(NO_MOVES);

  // Classification of every imported game move, by a separate engine worker
  // The review is started by the user (or shown right away if this game was reviewed before)
  const [isReviewRequested, setIsReviewRequested] = useState(false);
  // Increments on every game load, to reset per-game UI (e.g. the review panel's collapse state)
  const [gameLoadId, setGameLoadId] = useState(0);
  // Engine for live analysis and review (user's choice, remembered per browser)
  const [engineId, setEngineId] = usePersistentState('engine', DEFAULT_ENGINE_ID);
  const engine = getEngine(engineId);

  const review = useGameReview(importedGame && isReviewRequested ? importedMoves : null, engine.url, importedStartFen);
  // A review that ran to the end (not one shown from the cache) counts as a finished review
  const wasReviewRunning = useRef(false);
  useEffect(() => {
    if (review.isRunning) wasReviewRunning.current = true;
    else if (wasReviewRunning.current) {
      wasReviewRunning.current = false;
      if (!review.error && review.total > 0 && review.evaluated === review.total) goal('review_done');
    }
  }, [review.isRunning, review.error, review.evaluated, review.total]);

  // Stockfish hook for best move analysis (only with a game loaded: this screen analyzes imports)
  const { analysis, analyze, cancel, isLoading: isEngineLoading, error: engineError } = useStockfish(
    importedGame ? engine.url : null
  );

  // The game's positions, played once per game: every step is a lookup (src/gameLine.ts)
  const gameLine = useMemo(() => buildLine(importedMoves, importedStartFen), [importedMoves, importedStartFen]);
  // Displayed position: the game up to currentMoveIndex, then the user's variation on top. `position`
  // has no move history: threefold repetition comes from the line
  const { position, fen, gameResult, lastMove } = useMemo(() => {
    const line = variation.length > 0 ? continueLine(gameLine, currentMoveIndex, variation) : gameLine;
    const ply = currentMoveIndex + variation.length;
    const chess = new Chess(line.fens[ply]);
    const result: GameResult | null = getGameResult(chess, isThreefold(line, ply));
    return { position: chess, fen: line.fens[ply], gameResult: result, lastMove: line.moves[ply - 1] };
  }, [gameLine, currentMoveIndex, variation]);

  // Side to move in the displayed position (Stockfish scores are relative to it)
  const sideToMove = fen.split(' ')[1] as Color;

  // Close the imported game: back to the empty board waiting for an import
  const closeGame = () => {
    setImportedGame(null);
    setImportedMoves(NO_MOVES);
    setImportedStartFen(undefined);
    setImportedOutcome(undefined);
    setImportedPlayers(null);
    setImportedClocks(null);
    setCurrentMoveIndex(0);
    setVariation(NO_MOVES);
  };

  // Handle imported game load
  const handleGameLoad = ({ game: loadedGame, startFen, moves, players, perspective, clocks, outcome }: PreparedGame) => {
    // Show the game from the searched player's side (Black at the bottom if they played Black)
    if (perspective) setIsFlipped(perspective === 'b');
    setImportedGame(loadedGame);
    setImportedMoves(moves);
    setImportedStartFen(startFen);
    setImportedPlayers(players);
    setImportedClocks(clocks);
    setImportedOutcome(outcome);
    setCurrentMoveIndex(0);
    setVariation(NO_MOVES);
    setIsReviewRequested(hasCachedReview(moves, engine.url, startFen));
    setGameLoadId((id) => id + 1);
  };

  // A game opened from the profile screen arrives in the navigation state: load it once, then
  // drop the state so going back and forth doesn't load it again
  const location = useLocation();
  const navigate = useNavigate();
  const [externalImport, setExternalImport] = useState<{ game: ImportedGameData; summary: string } | null>(null);
  useEffect(() => {
    const state = location.state as OpenGameState | null;
    if (!state?.importGame) return;
    try {
      const prepared = prepareImportedGame(state.importGame, state.searchedPlayer);
      handleGameLoad({ ...prepared, perspective: prepared.perspective ?? state.perspective ?? null });
      setExternalImport({ game: state.importGame, summary: state.summary });
    } catch {
      // Unreadable PGN: stay on the current game
    }
    navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null });
  }, [location.state]);

  // Handle move navigation in imported game (leaves any variation)
  const handleMoveChange = useCallback((index: number) => {
    setCurrentMoveIndex(index);
    setVariation(NO_MOVES);
  }, []);

  // Play a move on the imported game's board: it extends the variation from the current game move
  const makeVariationMove = (sourceSquare: string, targetSquare: string) => {
    try {
      const move = new Chess(fen).move({ from: sourceSquare, to: targetSquare, promotion: 'q' });
      setVariation((prev) => [...prev, move.san]);
      return true;
    } catch {
      // Illegal move
      return false;
    }
  };

  // A move also in two taps or clicks (piece, then square), with its targets marked
  const tapMove = useTapToMove(fen, !!importedGame, makeVariationMove);

  // Analyze position after each move
  useEffect(() => {
    if (!importedGame || isEngineLoading || engineError) return;
    // Nothing to analyze once the game is over: stop the search and clear the lines
    if (gameResult) {
      cancel(fen);
      return;
    }
    // Short delay so fast navigation (e.g. a held arrow key) doesn't start a search per step
    const timer = setTimeout(() => {
      analyze(fen, 15, 2000);
    }, 100);
    return () => clearTimeout(timer);
  }, [importedGame, fen, gameResult, isEngineLoading, engineError, analyze, cancel]);

  // Best move arrow: follows the engine's current best line while it is still searching,
  // and is only shown for the position it was computed for
  const [showArrow, setShowArrow] = usePersistentState('showBestMoveArrow', true);
  // Board seen from Black; kept across games until flipped back
  const [isFlipped, setIsFlipped] = useState(false);
  // Auto-flip: the side to move is at the bottom; the flip button still inverts that view
  const [autoFlip, setAutoFlip] = usePersistentState('autoFlip', false);
  const boardFlipped = isFlipped !== (autoFlip && sideToMove === 'b');
  // Evaluation bar score: held until the new search settles, paired with its side to move
  const displayedScore = useDisplayedScore(analysis, fen);
  const bestMove = showArrow && analysis.fen === fen ? analysis.lines[0]?.moves[0] ?? analysis.bestMove : null;
  // After a reviewed error, the move the engine preferred instead (from the position before it),
  // in the error's class color
  const reviewedClass = importedGame && variation.length === 0 && currentMoveIndex > 0 ? review.classes[currentMoveIndex - 1] : null;
  const betterMove =
    reviewedClass && ERROR_CLASSES.includes(reviewedClass) ? review.bestMoves[currentMoveIndex - 1]?.uci ?? null : null;
  const betterMoveColor = reviewedClass ? MOVE_CLASS_META[reviewedClass].color : '';
  const arrows = useMemo(() => {
    const list: BoardArrow[] = [];
    // From UCI notation (e.g., "e2e4")
    if (betterMove) list.push({ from: betterMove.slice(0, 2), to: betterMove.slice(2, 4), color: betterMoveColor });
    if (bestMove) list.push({ from: bestMove.slice(0, 2), to: bestMove.slice(2, 4), color: '#22c55e' });
    return list;
  }, [bestMove, betterMove, betterMoveColor]);

  // Player row aligned with the board: offset by evaluation bar width (40px) + gap (8px)
  // Clocks follow the game position (a variation doesn't change them); the side to move is highlighted
  const renderPlayer = (player: PlayerInfo) => {
    const start = startInfo(importedStartFen);
    const clock =
      importedGame && importedClocks ? clockAt(importedClocks, player.color, currentMoveIndex, start.offset) : null;
    // Side to move at the game position (the next game move's color)
    const gameTurn = colorAt(currentMoveIndex, start);
    return (
      <div className="pl-12" style={{ width: `${boardWidth + 48}px` }}>
        <PlayerBar
          player={player}
          clock={clock === null ? null : formatClock(clock)}
          isActive={gameTurn === player.color && currentMoveIndex < importedMoves.length}
        />
      </div>
    );
  };

  // Players, evaluation bar and board
  const players = importedPlayers ?? DEFAULT_PLAYERS;
  // Only platform imports anchor the game rating on the players' ratings (a pasted PGN's Elo headers
  // don't: its players have no platform)
  const ratings = useMemo(
    () => ({
      w: importedPlayers?.white.platform ? importedPlayers.white.rating : undefined,
      b: importedPlayers?.black.platform ? importedPlayers.black.rating : undefined,
    }),
    [importedPlayers]
  );
  // The player whose pieces are at the bottom sits below the board
  const [topPlayer, bottomPlayer] = boardFlipped ? [players.white, players.black] : [players.black, players.white];
  // Last game move on the board and its review class (not shown while exploring a variation)
  const lastGameMove = useMemo(() => {
    if (!importedGame || currentMoveIndex === 0 || variation.length > 0) return null;
    const move = gameLine.moves[currentMoveIndex - 1];
    return move && { move, moveClass: review.classes[currentMoveIndex - 1] };
  }, [importedGame, gameLine, currentMoveIndex, variation.length, review.classes]);

  // Full effects only for a single step forward at a normal pace; jumps and quick flipping get the
  // light version (src/fx/navigation.ts). Worked out when the shown move changes.
  // (The previous showing is recorded after render, so a repeated render gives the same answer.)
  const shownMove = useRef<ShownMove | null>(null);
  const intensity = useMemo(
    () => navigationIntensity(shownMove.current, currentMoveIndex, performance.now()),
    [currentMoveIndex, gameLoadId]
  );
  useEffect(() => {
    shownMove.current = { index: currentMoveIndex, at: performance.now() };
  }, [currentMoveIndex, gameLoadId]);

  const isAudible = useSoundSettings().soundOn && !hidden;
  // The move's effects by the user's pack and settings (src/fx/): square tint, badge, intro, quake,
  // barrier… A new showing (game, move) restarts them
  const moveFx = useMoveFx(
    lastGameMove
      ? moveFxContext(lastGameMove.move, lastGameMove.moveClass, {
          boardWidth,
          flipped: boardFlipped,
          runKey: `${gameLoadId}-${currentMoveIndex}`,
          intensity,
        })
      : null,
    isAudible
  );

  // Result badges on the kings: a finished position (also in a variation), or the game's final
  // position with its recorded outcome
  const isAtGameEnd = !!importedGame && variation.length === 0 && currentMoveIndex === importedMoves.length;
  const outcome = gameResult ? outcomeFromResult(gameResult) : isAtGameEnd ? importedOutcome : undefined;

  // A dragged piece is already on its square: its move sounds at once
  const dropped = useRef(false);
  useMoveSound({
    game: importedGame ? String(gameLoadId) : null,
    ply: currentMoveIndex + variation.length,
    fen,
    active: isAudible,
    actions: lastMove ? moveActions(lastMove) : [],
    outcome,
    settleMs: moveFx.settleMs,
    dropped,
  });

  // The move's tint, with the tapped piece's selection and targets over it (stable while neither changes)
  const squareStyles = useMemo(
    () => mergeSquareStyles(moveFx.squareStyles, tapMove.squareStyles),
    [moveFx.squareStyles, tapMove.squareStyles]
  );

  // The board re-renders only when something on it changes: App renders on every engine update, and
  // rendering 64 squares each time dropped frames of the effects on phones. So its handlers are
  // stable, and the arrows are drawn apart (BoardArrows).
  const onPieceDrop = useStableCallback((from: string, to: string) => {
    dropped.current = makeVariationMove(from, to);
    return dropped.current;
  });
  const onSquareClick = useStableCallback((square: Square) => tapMove.onSquareClick(square));
  const onPieceDragBegin = useStableCallback(tapMove.onPieceDragBegin);
  const onPieceDragEnd = useStableCallback(tapMove.onPieceDragEnd);
  const onGameLoad = useStableCallback(handleGameLoad);
  const hasGame = !!importedGame;
  const chessboard = useMemo(
    () => (
      <Chessboard
        // Empty board until a game is imported
        position={hasGame ? fen : EMPTY_POSITION}
        animationDuration={BOARD_ANIMATION_MS}
        boardWidth={boardWidth}
        boardOrientation={boardFlipped ? 'black' : 'white'}
        // Declared parameters: the board checks onPieceDrop.length and moves the piece by itself when it's 0
        onPieceDrop={(from, to) => onPieceDrop(from, to)}
        onSquareClick={onSquareClick}
        onPieceDragBegin={onPieceDragBegin}
        onPieceDragEnd={onPieceDragEnd}
        // Nothing to move until a game is imported (playing is on the Play screen)
        arePiecesDraggable={hasGame}
        customSquareStyles={squareStyles}
        // Squares are tiles (they can jump in a quake) over a dark background showing through the gaps
        customSquare={QuakeSquare as any}
        {...QUAKE_BOARD_PROPS}
        customBoardStyle={BOARD_STYLE}
      />
    ),
    [hasGame, fen, boardWidth, boardFlipped, squareStyles, onPieceDrop, onSquareClick, onPieceDragBegin, onPieceDragEnd]
  );

  const board = (
    // Where there is room (board at full 600px), right padding mirrors the evaluation bar so the board itself is centered
    <div className="flex flex-col gap-2 xl:col-start-2 min-[728px]:pr-12">
      {renderPlayer(topPlayer)}
      <div className="flex gap-2 items-stretch">
        <EvaluationBar
          score={displayedScore?.score ?? null}
          height={boardWidth}
          currentMove={displayedScore?.turn ?? sideToMove}
          result={gameResult?.score}
          flipped={boardFlipped}
        />
        <div className="relative" style={{ width: `${boardWidth}px`, height: `${boardWidth}px` }}>
          <QuakeContext.Provider value={moveFx.tiles}>{chessboard}</QuakeContext.Provider>
          {/* Arrows hide while the tiles animate (quake, slice): they don't move with the tiles */}
          {!moveFx.tilesBusy && arrows.length > 0 && <BoardArrows arrows={arrows} boardWidth={boardWidth} flipped={boardFlipped} />}
          {moveFx.overlay}
          {/* The end of the game comes after its last move's effects */}
          {outcome && moveFx.settled && (
            <KingBadges
              key={`${gameLoadId}-${currentMoveIndex}-${fen}`}
              board={position}
              outcome={outcome}
              boardWidth={boardWidth}
              flipped={boardFlipped}
              animate={variation.length > 0 || intensity === 'full'}
              afterSlide={moveFx.settleMs === 0}
            />
          )}
          {engineError && (
            <div className="absolute top-2 right-2 bg-red-800/90 text-white px-3 py-1 rounded-lg text-sm">
              ⚠️ {t('analysis.engineError')}
            </div>
          )}
        </div>
      </div>
      {renderPlayer(bottomPlayer)}
      {importedGame && isReviewRequested && review.total > 0 && (
        <div className="pl-12">
          <EvalGraph
            whiteWin={review.whiteWin}
            classes={review.classes}
            currentMoveIndex={currentMoveIndex}
            onJump={handleMoveChange}
            width={boardWidth}
            // The player's side, not auto-flip: the graph shouldn't turn over on every move
            flipped={isFlipped}
          />
        </div>
      )}
    </div>
  );

  return (
    <div className={hidden ? 'hidden' : 'w-full'}>
      {/* Board centered with the sidebar to its right on wide screens; sidebar below the board otherwise.
          The side columns share free space equally, and the right one never gets narrower than the sidebar.
          When stacked, the sidebar spans the eval bar + board on phones and exactly the board from 728px up. */}
      <div className="w-full grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_auto_minmax(18rem,1fr)] gap-4 xl:gap-6 justify-items-center items-start">
        {board}
        <aside
          className="flex flex-col gap-3 w-(--sidebar-width) min-[728px]:w-(--board-width) xl:w-72 xl:justify-self-start xl:mt-10"
          style={{ '--sidebar-width': `${boardWidth + 48}px`, '--board-width': `${boardWidth}px` } as CSSProperties}
        >
          <GameImporter onGameLoad={onGameLoad} external={externalImport} />
          {!importedGame && <p className="px-1 text-sm text-gray-400">{t('analysis.importHint')}</p>}
          {importedGame && (
            <MoveNavigator
              moves={importedMoves}
              startFen={importedStartFen}
              currentMoveIndex={currentMoveIndex}
              onMoveChange={handleMoveChange}
              variation={variation}
              onVariationChange={setVariation}
              moveClasses={review.classes}
            />
          )}
          {/* A FEN import has no moves to review */}
          {importedGame && importedMoves.length > 0 && (
            <GameReviewPanel
              // New game → fresh panel (expanded again)
              key={gameLoadId}
              review={review}
              ratings={ratings}
              moves={importedMoves}
              startFen={importedStartFen}
              isRequested={isReviewRequested}
              onRequestChange={setIsReviewRequested}
              currentMoveIndex={currentMoveIndex}
              onJump={handleMoveChange}
            />
          )}
          {importedGame && (
            <PrincipalVariations
              analysis={analysis}
              fen={fen}
              gameOver={gameResult && t(gameResult.message)}
              showArrow={showArrow}
              onShowArrowChange={setShowArrow}
              engineId={engine.id}
              onEngineChange={setEngineId}
              isEngineLoading={isEngineLoading}
            />
          )}
          {/* Flip button and its auto-flip switch, grouped tightly as one control */}
          <div className="flex flex-col gap-1">
            <button
              onClick={() => setIsFlipped((flipped) => !flipped)}
              aria-pressed={isFlipped}
              className="w-full flex items-center justify-center gap-2 px-5 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg font-medium transition-colors"
            >
              <ArrowUpDown className="w-4 h-4" />
              {t('game.flipBoard')}
            </button>
            {/* Auto-flip switch: turn the board so the side to move is at the bottom */}
            <button
              role="switch"
              aria-checked={autoFlip}
              onClick={() => setAutoFlip(!autoFlip)}
              className="w-full flex items-center justify-between gap-2 px-3 py-0.5 text-xs text-gray-400 hover:text-white group"
            >
              <span>{t('game.autoFlip')}</span>
              <span
                className={`relative shrink-0 w-7 h-3.5 rounded-full transition-colors ${
                  autoFlip ? 'bg-steel-blue' : 'bg-gray-600 group-hover:bg-gray-500'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-2.5 h-2.5 rounded-full bg-white transition-transform ${
                    autoFlip ? 'translate-x-3.5' : ''
                  }`}
                />
              </span>
            </button>
            {/* Move animations on/off (the full settings, MoveFxPanel, will live elsewhere) */}
            <MoveFxSwitch />
            <SoundSwitch />
          </div>
          {importedGame && (
            <button
              onClick={closeGame}
              className="w-full px-5 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg font-medium transition-colors"
            >
              {t('game.closeGame')}
            </button>
          )}
        </aside>
      </div>
    </div>
  );
}

export default App;
