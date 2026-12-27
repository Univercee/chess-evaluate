import { useState, useCallback, useMemo, useEffect, useRef, CSSProperties } from 'react';
import { buildLine, continueLine, isThreefold, linePosition } from './gameLine';
import { useStableCallback } from './hooks/useStableCallback';
import { useBoardLayout } from './hooks/useBoardWidth';
import { goal } from './analytics';
import { BOARD_ANIMATION_MS, NO_SELECT } from './components/boardConfig';
import { colorAt, startInfo } from './startPosition';
import { KING_BADGES_SHOWN_MS, KingBadges } from './components/KingBadges';
import { QUAKE_BOARD_BACKGROUND, QUAKE_BOARD_PROPS, QUAKE_NOTATION_STYLE, QuakeContext, QuakeSquare } from './components/QuakeBoard';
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
import { useLocation, useNavigate } from 'react-router';
import { PlayerBar, PlayerInfo } from './components/PlayerBar';
import { capturedPieces } from './capturedPieces';
import { MoveNavigator, ShownLine } from './components/MoveNavigator';
import { PrincipalVariations } from './components/PrincipalVariations';
import { useEngineArrows } from './hooks/useEngineArrows';
import { MoveReview } from './components/MoveReview';
import { MoveCommentary } from './components/MoveCommentary';
import { ReviewActionSlot } from './components/ReviewActionSlot';
import { ReviewOverlay } from './components/ReviewOverlay';
import { ERROR_CLASSES, MOVE_CLASS_META } from './components/MoveClassBadge';
import { moveActions, moveFxContext } from './fx/context';
import { useSoundSettings } from './sound/prefs';
import { useMoveSound } from './sound/useMoveSound';
import { navigationIntensity, ShownMove } from './fx/navigation';
import { useMoveFx } from './fx/useMoveFx';
import { canDragPiece } from './board/tapMove';
import { mergeSquareStyles, useTapToMove } from './board/useTapToMove';
import { usePromotion } from './board/promotion';
import { clockAt, formatClock, GameClocks } from './importers/clocks';
import { hasCachedReview, useGameReview } from './review/useGameReview';
import { advance, goToStep, isAtEnd, LinePlayback, playableLines, playbackDelay, startPlayback, stepBack, stepForward, togglePlaying } from './review/commentLine';
import { useGameOpenings } from './openings/useGameOpenings';
import { GameResult, getGameResult } from './gameResult';
import { useStockfish } from './hooks/useStockfish';
import { usePersistentState } from './hooks/usePersistentState';
import { DEFAULT_ENGINE_ID, getEngine } from './engines';

/** The review always runs the default engine (Stockfish 19 Lite): the engine choice is for the best lines */
const REVIEW_ENGINE_URL = getEngine(DEFAULT_ENGINE_ID).url;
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
  ...NO_SELECT,
  borderRadius: '4px',
  boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5)',
  background: QUAKE_BOARD_BACKGROUND,
  // Two quick taps on nearby squares (a move in two taps) aren't a double-tap zoom on iOS
  touchAction: 'manipulation',
};

/** Navigation state that opens a game on the analysis screen (sent by the profile and Play screens) */
export interface OpenGameState {
  importGame: ImportedGameData;
  searchedPlayer: string;
  /** Side to show at the bottom when `searchedPlayer` doesn't identify one (games played here) */
  perspective?: 'w' | 'b';
  /** Start the game review at once ("Analyze game" after playing) */
  startReview?: boolean;
}

interface AppProps {
  /** Another screen is shown: the analysis stays mounted (game, review, engine) but hidden */
  hidden?: boolean;
  /** The last game another screen sent here (Root); each one is loaded once */
  openGame?: OpenGameState | null;
}

/** Analysis screen: an imported game on the board, its evaluation, review and the sidebar */
function App({ hidden = false, openGame = null }: AppProps) {
  // Re-render the whole tree with new strings when the language changes
  useLanguage();
  const boardLayout = useBoardLayout();
  const { boardWidth } = boardLayout;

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
  // The lines of the move's comment shown on the board (Shade's card, "Show"), over the game's
  // position and the variation, which both stay as they are and come back after it
  const [playback, setPlayback] = useState<LinePlayback | null>(null);

  // Classification of every imported game move, by a separate engine worker
  // The review is started by the user (or shown right away if this game was reviewed before)
  const [isReviewRequested, setIsReviewRequested] = useState(false);
  // The review over the board: opens on every import of a game with moves (to start the review or
  // skip it, or with its results), closed to step through the game
  const [isReviewOverlayOpen, setIsReviewOverlayOpen] = useState(false);
  // Increments on every game load, to reset per-game UI (e.g. the move effects' showing)
  const [gameLoadId, setGameLoadId] = useState(0);
  // Engine for live analysis, the best lines (user's choice, remembered per browser); the review has its own
  const [engineId, setEngineId] = usePersistentState('engine', DEFAULT_ENGINE_ID);
  const engine = getEngine(engineId);

  // Only platform imports anchor the game rating on the players' ratings (a pasted PGN's Elo headers
  // don't: its players have no platform)
  const ratings = useMemo(
    () => ({
      w: importedPlayers?.white.platform ? importedPlayers.white.rating : undefined,
      b: importedPlayers?.black.platform ? importedPlayers.black.rating : undefined,
    }),
    [importedPlayers]
  );
  const review = useGameReview(importedGame && isReviewRequested ? importedMoves : null, REVIEW_ENGINE_URL, importedStartFen, {
    outcome: importedOutcome,
    ratings,
    // A cached review made with other server rules: the game is not reviewed any more (Start shows)
    onStale: () => setIsReviewRequested(false),
  });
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
  // What the board shows: the game up to a move, then the user's variation on top, or the comment's line
  const shownFrom = playback ? playback.lines[playback.line].ply : currentMoveIndex;
  const shownMoves = useMemo(
    () => (playback ? playback.lines[playback.line].moves.slice(0, playback.step) : variation),
    [playback, variation]
  );
  // Displayed position: that game move, then those moves on top. `position`
  // has no move history: threefold repetition comes from the line
  const { position, fen, enginePosition, gameResult, lastMove, captured } = useMemo(() => {
    const line = shownMoves.length > 0 ? continueLine(gameLine, shownFrom, shownMoves) : gameLine;
    const ply = shownFrom + shownMoves.length;
    const chess = new Chess(line.fens[ply]);
    const result: GameResult | null = getGameResult(chess, isThreefold(line, ply));
    // The pieces each side took up to the shown position, the variation's too
    const captured = capturedPieces(line.moves.slice(0, ply));
    // For the engine, the moves too: it can't see a draw by repetition from the FEN
    const enginePosition = linePosition(line, ply);
    return { position: chess, fen: line.fens[ply], enginePosition, gameResult: result, lastMove: line.moves[ply - 1], captured };
  }, [gameLine, shownFrom, shownMoves]);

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
    setPlayback(null);
    setIsReviewOverlayOpen(false);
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
    setPlayback(null);
    setIsReviewRequested(hasCachedReview(moves, REVIEW_ENGINE_URL, startFen));
    // A FEN import has no moves to review
    setIsReviewOverlayOpen(moves.length > 0);
    setGameLoadId((id) => id + 1);
  };

  // A game opened from another screen (it arrives in the navigation state, through Root): load it once,
  // then drop the state so going back and forth doesn't load it again
  const location = useLocation();
  const navigate = useNavigate();
  const [externalImport, setExternalImport] = useState<{ game: ImportedGameData } | null>(null);
  useEffect(() => {
    if (!openGame) return;
    try {
      const prepared = prepareImportedGame(openGame.importGame, openGame.searchedPlayer);
      handleGameLoad({ ...prepared, perspective: prepared.perspective ?? openGame.perspective ?? null });
      setExternalImport({ game: openGame.importGame });
      // A cached review shows anyway; otherwise it starts as if Start had been pressed
      if (openGame.startReview && prepared.moves.length > 0) {
        if (!hasCachedReview(prepared.moves, REVIEW_ENGINE_URL, prepared.startFen)) goal('review_start', { from: 'play' });
        setIsReviewRequested(true);
      }
    } catch {
      // Unreadable PGN: stay on the current game
    }
    // Not when another tab was opened before the analysis had loaded: the state isn't on this address
    if (location.state) navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null });
  }, [openGame]);

  // Handle move navigation in imported game (leaves any variation and the review over the board)
  const handleMoveChange = useCallback((index: number) => {
    setCurrentMoveIndex(index);
    setVariation(NO_MOVES);
    setPlayback(null);
    setIsReviewOverlayOpen(false);
  }, []);
  const handleVariationChange = useCallback((moves: string[]) => {
    setVariation(moves);
    setPlayback(null);
  }, []);
  const openReviewOverlay = useCallback(() => {
    setPlayback(null);
    setIsReviewOverlayOpen(true);
  }, []);
  const closeReviewOverlay = useCallback(() => setIsReviewOverlayOpen(false), []);

  // The lines the shown move's comment tells about: played move by move, listed as a variation in the
  // moves; stepping through it by hand pauses it
  const commentLines = useMemo(
    () => playableLines(currentMoveIndex > 0 ? review.lines?.[currentMoveIndex - 1] : undefined, gameLine.fens),
    [review.lines, currentMoveIndex, gameLine]
  );
  const toggleLine = useStableCallback(() => {
    setIsReviewOverlayOpen(false);
    setPlayback(playback ? togglePlaying(playback) : startPlayback(commentLines));
  });
  const closeLine = useCallback(() => setPlayback(null), []);
  useEffect(() => {
    if (!playback?.playing || hidden) return;
    const timer = setTimeout(() => setPlayback(advance(playback)), playbackDelay(playback));
    return () => clearTimeout(timer);
  }, [playback, hidden]);
  const lineState = !playback ? 'closed' : playback.playing ? 'playing' : isAtEnd(playback) ? 'ended' : 'paused';
  // Memoized, as the move list is
  const shownLine = useMemo(
    (): ShownLine | null =>
      playback && {
        ...playback.lines[playback.line],
        step: playback.step,
        canGoForward: !isAtEnd(playback),
        onStep: (step) => setPlayback(goToStep(playback, step)),
        onPrevious: () => setPlayback(stepBack(playback)),
        onNext: () => setPlayback(stepForward(playback)),
        onLeave: closeLine,
      },
    [playback, closeLine]
  );

  // Play a move on the imported game's board: it extends the variation from the current game move, or
  // goes on from a paused line, which becomes the user's variation
  const makeVariationMove = (sourceSquare: string, targetSquare: string, promotion = 'q') => {
    try {
      const move = new Chess(fen).move({ from: sourceSquare, to: targetSquare, promotion });
      if (playback) {
        setCurrentMoveIndex(shownFrom);
        setPlayback(null);
      }
      setVariation([...shownMoves, move.san]);
      return true;
    } catch {
      // Illegal move
      return false;
    }
  };

  // A move also in two taps or clicks (piece, then square), with its targets marked
  // A pawn reaching the last rank first asks for the piece
  const promotion = usePromotion(fen, makeVariationMove);
  const tapMove = useTapToMove(fen, !!importedGame && !playback?.playing, promotion.tryMove);
  // Not tapMove's, which turns false while a line plays: the board reads this again only when the position
  // changes, and the pieces would stay locked after a pause. arePiecesDraggable locks them while it plays
  const isDraggablePiece = useCallback(({ piece }: { piece: string }) => canDragPiece(fen, piece), [fen]);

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
      analyze(fen, 15, 2000, enginePosition);
    }, 100);
    return () => clearTimeout(timer);
  }, [importedGame, fen, enginePosition, gameResult, isEngineLoading, engineError, analyze, cancel]);

  // Best move arrow: follows the engine's current best line while it is still searching,
  // and is only shown for the position it was computed for
  const [showArrow, setShowArrow] = usePersistentState('showBestMoveArrow', true);
  // Board seen from Black; kept across games until flipped back
  const [isFlipped, setIsFlipped] = useState(false);
  // What everything drawn over the board follows (rows, eval bar, badges)
  const boardFlipped = isFlipped;
  // Evaluation bar score: held until the new search settles, paired with its side to move
  const displayedScore = useDisplayedScore(analysis, fen);
  // The engine's arrows: one per best line, with its evaluation (src/hooks/useEngineArrows.ts)
  const { arrows: engineArrows, arrowOptions } = useEngineArrows(analysis, fen, showArrow);
  // After a reviewed error, the move the engine preferred instead (from the position before it),
  // in the error's class color
  const reviewedClass = importedGame && !playback && variation.length === 0 && currentMoveIndex > 0 ? review.classes[currentMoveIndex - 1] : null;
  const betterMove =
    reviewedClass && ERROR_CLASSES.includes(reviewedClass) ? review.bestMoves[currentMoveIndex - 1]?.uci ?? null : null;
  const isPlaying = playback?.playing ?? false;
  const betterMoveColor = reviewedClass ? MOVE_CLASS_META[reviewedClass].color : '';
  const arrows = useMemo(() => {
    const list: BoardArrow[] = [];
    // A line playing by itself is told by its moves alone
    if (isPlaying) return list;
    // From UCI notation (e.g., "e2e4")
    if (betterMove) list.push({ from: betterMove.slice(0, 2), to: betterMove.slice(2, 4), color: betterMoveColor });
    return [...list, ...engineArrows];
  }, [engineArrows, betterMove, betterMoveColor, isPlaying]);

  // The opening as each side played it; theory starts from the standard position
  const openings = useGameOpenings(importedGame && !importedStartFen ? importedMoves : null);

  // Player row aligned with the board: offset by the evaluation bar's column (bar + gap)
  // Clocks follow the game position (a variation doesn't change them); the side to move is highlighted
  const renderPlayer = (player: PlayerInfo) => {
    const start = startInfo(importedStartFen);
    const clock =
      importedGame && importedClocks ? clockAt(importedClocks, player.color, currentMoveIndex, start.offset) : null;
    // Side to move at the game position (the next game move's color)
    const gameTurn = colorAt(currentMoveIndex, start);
    return (
      <div style={{ paddingLeft: boardLayout.column, width: boardWidth + boardLayout.column }}>
        <PlayerBar
          player={player}
          opening={openings[player.color]}
          openingLine={importedMoves.slice(0, openings[player.color]?.plies)}
          clock={clock === null ? null : formatClock(clock)}
          isActive={gameTurn === player.color && currentMoveIndex < importedMoves.length}
          captured={captured[player.color]}
        />
      </div>
    );
  };

  // Players, evaluation bar and board
  const players = importedPlayers ?? DEFAULT_PLAYERS;
  // The player whose pieces are at the bottom sits below the board
  const [topPlayer, bottomPlayer] = boardFlipped ? [players.white, players.black] : [players.black, players.white];
  // Last game move on the board and its review class (not shown while exploring a variation or during a
  // comment's line)
  const isLineShown = playback !== null;
  const lastGameMove = useMemo(() => {
    if (!importedGame || isLineShown || currentMoveIndex === 0 || variation.length > 0) return null;
    const move = gameLine.moves[currentMoveIndex - 1];
    return move && { move, moveClass: review.classes[currentMoveIndex - 1] };
  }, [importedGame, isLineShown, gameLine, currentMoveIndex, variation.length, review.classes]);

  // Full effects only for a single step forward at a normal pace; jumps and quick flipping get the
  // light version (src/fx/navigation.ts). Worked out when the shown move changes, and again around a
  // comment's line, so the move comes back after it in the light version.
  // (The previous showing is recorded after render, so a repeated render gives the same answer.)
  const shownMove = useRef<ShownMove | null>(null);
  const intensity = useMemo(
    () => navigationIntensity(shownMove.current, currentMoveIndex, performance.now()),
    [currentMoveIndex, gameLoadId, isLineShown]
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
  const isAtGameEnd = !!importedGame && !playback && variation.length === 0 && currentMoveIndex === importedMoves.length;
  const outcome = gameResult ? outcomeFromResult(gameResult) : isAtGameEnd ? importedOutcome : undefined;

  // A dragged piece is already on its square: its move sounds at once
  const dropped = useRef(false);
  useMoveSound({
    game: importedGame ? String(gameLoadId) : null,
    ply: shownFrom + shownMoves.length,
    fen,
    active: isAudible,
    actions: lastMove ? moveActions(lastMove) : [],
    outcome,
    settleMs: moveFx.settleMs,
    leadMs: moveFx.leadMs,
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
    dropped.current = tapMove.onPieceDrop(from, to);
    return dropped.current;
  });
  const onSquareClick = useStableCallback((square: Square) => tapMove.onSquareClick(square));
  const onPieceDragBegin = useStableCallback(tapMove.onPieceDragBegin);
  const onPieceDragEnd = useStableCallback(tapMove.onPieceDragEnd);
  const onGameLoad = useStableCallback(handleGameLoad);
  const hasGame = !!importedGame;
  // During the move's prelude the board still shows the position before it
  const boardFen = moveFx.leading && lastGameMove ? lastGameMove.move.before : fen;
  const chessboard = useMemo(
    () => (
      <Chessboard
        // Empty board until a game is imported
        position={hasGame ? boardFen : EMPTY_POSITION}
        animationDuration={BOARD_ANIMATION_MS}
        boardWidth={boardWidth}
        boardOrientation={boardFlipped ? 'black' : 'white'}
        // Declared parameters: the board checks onPieceDrop.length and moves the piece by itself when it's 0
        onPieceDrop={(from, to) => onPieceDrop(from, to)}
        onSquareClick={onSquareClick}
        onPieceDragBegin={onPieceDragBegin}
        onPieceDragEnd={onPieceDragEnd}
        isDraggablePiece={isDraggablePiece}
        // Nothing to move until a game is imported (playing is on the Play screen)
        arePiecesDraggable={hasGame && !moveFx.leading && !isPlaying}
        customSquareStyles={squareStyles}
        // Squares are tiles (they can jump in a quake) over a dark background showing through the gaps
        customSquare={QuakeSquare as any}
        {...QUAKE_BOARD_PROPS}
        customNotationStyle={QUAKE_NOTATION_STYLE}
        customBoardStyle={BOARD_STYLE}
        {...promotion.boardProps}
      />
    ),
    [hasGame, boardFen, moveFx.leading, isPlaying, boardWidth, boardFlipped, squareStyles, onPieceDrop, onSquareClick, onPieceDragBegin, onPieceDragEnd, isDraggablePiece, promotion.boardProps.showPromotionDialog, promotion.boardProps.promotionToSquare]
  );

  const isReviewShown = isReviewOverlayOpen && hasGame && importedMoves.length > 0;

  const board = (
    // Where there is room (board at full 600px), right padding mirrors the evaluation bar so the board itself is centered
    <div className="flex flex-col gap-2 xl:col-start-2 xl:row-start-1 xl:row-span-2 min-[728px]:pr-12">
      {renderPlayer(topPlayer)}
      <div className="flex items-stretch" style={{ gap: boardLayout.gap }}>
        <EvaluationBar
          score={displayedScore?.score ?? null}
          width={boardLayout.barWidth}
          height={boardWidth}
          currentMove={displayedScore?.turn ?? sideToMove}
          result={gameResult?.score}
          flipped={boardFlipped}
        />
        <div className="relative" style={{ width: `${boardWidth}px`, height: `${boardWidth}px` }}>
          <QuakeContext.Provider value={moveFx.tiles}>{chessboard}</QuakeContext.Provider>
          {/* Arrows hide while the tiles animate (quake, slice): they don't move with the tiles. They,
              the effects and the badges also leave the board while the promoted piece is chosen: the
              board's dialog can't be raised above them */}
          {!moveFx.tilesBusy && !promotion.open && arrows.length > 0 && <BoardArrows arrows={arrows} boardWidth={boardWidth} flipped={boardFlipped} />}
          {!promotion.open && moveFx.overlay}
          {/* The end of the game comes after its last move's effects */}
          {outcome && moveFx.settled && !promotion.open && (
            <KingBadges
              key={`${gameLoadId}-${currentMoveIndex}-${fen}`}
              board={position}
              outcome={outcome}
              boardWidth={boardWidth}
              flipped={boardFlipped}
              animate={shownMoves.length > 0 || intensity === 'full'}
              afterSlide={moveFx.settleMs === 0}
              hideAfterMs={KING_BADGES_SHOWN_MS}
            />
          )}
          {isReviewShown && (
            <ReviewOverlay
              review={review}
              ratings={ratings}
              startFen={importedStartFen}
              isRequested={isReviewRequested}
              onRequestChange={setIsReviewRequested}
              currentMoveIndex={currentMoveIndex}
              onJump={handleMoveChange}
              onClose={closeReviewOverlay}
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
    </div>
  );

  // The review under the move navigation: the evaluation graph (the move's class and the review's
  // button are with Shade). Memoized, as the move list is: App renders on every engine update
  const hasMoves = importedMoves.length > 0;
  const moveReview = useMemo(
    () =>
      // A FEN import has no moves to review
      hasMoves && (
        <MoveReview
          review={review}
          moves={importedMoves}
          flipped={isFlipped}
          currentMoveIndex={currentMoveIndex}
          onJump={handleMoveChange}
        />
      ),
    [hasMoves, review, importedMoves, isFlipped, currentMoveIndex, handleMoveChange]
  );

  // Shade, the shown move's class and the review's button; before an import he waits for a game, the
  // importer under his speech bubble (hidden, not unmounted, while a game is loaded: it keeps the fetched
  // games and imports a game opened from another screen; Close game shows it again). At the top of the
  // sidebar beside the board, above the board where the sidebar is under it, so he is seen with the move.
  // Memoized like the review: App renders on every engine update
  const commentary = useMemo(
    () => (
      <MoveCommentary
        importing={!hasGame}
        review={review}
        moves={importedMoves}
        startFen={importedStartFen}
        currentMoveIndex={currentMoveIndex}
        flipped={isFlipped}
        onToggleLine={commentLines.length > 0 ? toggleLine : undefined}
        onCloseLine={closeLine}
        lineState={lineState}
      >
        <GameImporter onGameLoad={onGameLoad} external={externalImport} hasGame={hasGame} className={hasGame ? 'hidden' : 'mt-3'} />
      </MoveCommentary>
    ),
    [externalImport, onGameLoad, hasGame, review, importedMoves, importedStartFen, currentMoveIndex, isFlipped, commentLines, toggleLine, closeLine, lineState]
  );

  // The review's button (start, progress, results), under Flip board; a FEN import has none. Memoized:
  // App renders on every engine update
  const reviewAction = useMemo(
    () =>
      hasMoves && (
        <ReviewActionSlot
          review={review}
          isRequested={isReviewRequested}
          onRequestChange={setIsReviewRequested}
          isOverlayOpen={isReviewOverlayOpen}
          onOpenOverlay={openReviewOverlay}
        />
      ),
    [hasMoves, review, isReviewRequested, isReviewOverlayOpen, openReviewOverlay]
  );

  return (
    <div className={hidden ? 'hidden' : 'w-full'}>
      {/* Board centered with the sidebar to its right on wide screens; sidebar below the board otherwise.
          The side columns share free space equally, and the right one never gets narrower than the sidebar.
          When stacked, the sidebar spans the eval bar + board on phones and exactly the board from 728px up.
          Beside the board, Shade's card and the rest of the sidebar are two rows the board spans; the second
          takes the board's extra height (1fr), so the card's row stays as tall as the card. */}
      <div
        className="w-full grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_auto_minmax(18rem,1fr)] xl:grid-rows-[auto_1fr] gap-4 xl:gap-x-6 xl:gap-y-3 justify-items-center items-start"
        style={{ '--sidebar-width': `${boardWidth + boardLayout.column}px`, '--board-width': `${boardWidth}px` } as CSSProperties}
      >
        {/* Shade's card: above the board where the sidebar is under it, at the top of the sidebar beside it.
            One element moved by the grid, never two: crossing the breakpoint must not remount it (the
            importer would lose what was typed, Shade his canvas). It stays bright while a window is open
            over the board: he goes on commenting */}
        <div className="w-(--sidebar-width) min-[728px]:w-(--board-width) xl:w-72 xl:col-start-3 xl:row-start-1 xl:justify-self-start xl:mt-5">
          {commentary}
        </div>
        {board}
        <aside className="flex flex-col gap-3 w-(--sidebar-width) min-[728px]:w-(--board-width) xl:w-72 xl:col-start-3 xl:row-start-2 xl:justify-self-start">
          <div className="relative flex flex-col gap-3">
            {importedGame && (
              <MoveNavigator
                moves={importedMoves}
                startFen={importedStartFen}
                currentMoveIndex={currentMoveIndex}
                onMoveChange={handleMoveChange}
                variation={variation}
                onVariationChange={handleVariationChange}
                line={shownLine}
                moveClasses={review.classes}
                keyboard={!hidden}
                footer={moveReview}
              />
            )}
            {importedGame && (
              <PrincipalVariations
                analysis={analysis}
                fen={fen}
                gameOver={gameResult && t(gameResult.message)}
                showArrow={showArrow}
                onShowArrowChange={setShowArrow}
                arrowOptions={arrowOptions}
                engineId={engine.id}
                onEngineChange={setEngineId}
                isEngineLoading={isEngineLoading}
              />
            )}
            {importedGame && (
              <button
                onClick={closeGame}
                className="w-full px-5 py-2 bg-red-950/70 hover:bg-red-900/70 border border-red-900/60 text-white rounded-lg font-medium transition-colors"
              >
                {t('game.closeGame')}
              </button>
            )}
            {/* Move animations and sound are in the settings menu (header) */}
            {importedGame && (
              <button
                onClick={() => setIsFlipped((flipped) => !flipped)}
                aria-pressed={isFlipped}
                className="w-full h-8 flex items-center justify-center gap-2 px-4 bg-gray-700 hover:bg-gray-600 text-white rounded-md text-sm font-medium transition-colors"
              >
                <ArrowUpDown className="w-4 h-4" />
                {t('game.flipBoard')}
              </button>
            )}
            {reviewAction}
            {/* While a window is open over the board, the rest of the sidebar is dimmed as the board is, and
                the clicks on it go nowhere */}
            {isReviewShown && <div data-sidebar-shade className="absolute inset-0 z-20 bg-gray-900/75" aria-hidden />}
          </div>
        </aside>
      </div>
    </div>
  );
}

export default App;
