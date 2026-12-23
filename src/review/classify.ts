import { Chess, Color, PieceSymbol } from 'chess.js';
import { StockfishScore } from '../hooks/useStockfish';

/**
 * Move classification for game review.
 *
 * Implemented from published rules (no code copied):
 * - Win probability and the inaccuracy/mistake thresholds follow Lichess:
 *   winning chances = 2 / (1 + e^(-0.00368208·cp)) - 1 with cp capped at ±1000 (mates count as ±1000),
 *   and a drop of 0.1 / 0.2 in winning chances (= 5 / 10 win-% points) is an inaccuracy /
 *   mistake (Lichess's blunder, 0.3 = 15 points, isn't used: see blunder below).
 *   https://github.com/lichess-org/lila (modules/tree/src/main/Advice.scala, scalachess eval.scala),
 *   https://github.com/lichess-org/lila/pull/11148
 * - Only move, best, excellent and good follow the scheme of the open-source Chess.com-style review
 *   in Chesskit (https://github.com/GuillaumeSD/Chesskit): only move = every alternative is at least
 *   10 win-% points worse, excellent/good = losing under 2 / 5 win-% points.
 * - Brilliant, blunder and miss follow Chess.com's published descriptions:
 *   - brilliant = a sound sacrifice of a piece or the exchange: after the move the opponent can win
 *     a piece or the exchange (whether or not taking is good for them), and the move loses at most
 *     3.5 win-% points; a piece the opponent could already win before their previous move isn't
 *     sacrificed again (a capture taken back a move late, an offer not taken). In the endgame it
 *     must be the only strong move, and when the mover is already well ahead in material it must
 *     not lower the evaluation;
 *   - blunder = a loss of 20+ win-% points (Chess.com's 0.20 expected points) that gives up the
 *     mover's own material (compared with the best line: a piece lost whatever is played isn't
 *     given up by this move, a piece the opponent just took and can be taken back is), allows mate,
 *     or lets a winning position (70%+) be drawn by rule (stalemate, repetition, insufficient
 *     material, 50 moves); a loss of 10+ without any of these, however big, is a mistake (our own
 *     rules, closer to Chess.com than Lichess, which calls any 15+ loss a blunder);
 *   - miss = a loss of 10+ win-% points right after the opponent's mistake, blunder or miss (the
 *     chance it gave was let go), unless the move is a blunder itself; a smaller loss there stays
 *     an inaccuracy;
 *   - book = a move of opening theory (src/openings/), whatever its class would be, unless it is a
 *     blunder, a mistake or a miss: the tables also name bad openings (the Damiano Defense).
 */

export type MoveClass =
  | 'brilliant'
  | 'only'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder'
  | 'forced';

/** Engine line; score is relative to the side to move in the evaluated position */
export interface EngineLine {
  score: StockfishScore;
  pv: string[];
}

/** Engine evaluation of a position: best lines first (MultiPV) */
export interface PositionEval {
  lines: EngineLine[];
}

const CP_CEILING = 1000;

/**
 * Win probability (0-100) for the side to move
 */
export function winPercent(score: StockfishScore): number {
  const cp =
    score.type === 'mate'
      ? score.value > 0
        ? CP_CEILING
        : -CP_CEILING // mate 0: the side to move is checkmated
      : Math.max(-CP_CEILING, Math.min(CP_CEILING, score.value));
  const winningChances = 2 / (1 + Math.exp(-0.00368208 * cp)) - 1;
  return 50 + 50 * winningChances;
}

const PIECE_VALUES: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** Material of `color` minus the opponent's, in pawns; optionally pieces only */
function materialBalance(chess: Chess, color: Color, includePawns = true): number {
  let balance = 0;
  for (const row of chess.board()) {
    for (const square of row) {
      if (!square || (!includePawns && square.type === 'p')) continue;
      balance += (square.color === color ? 1 : -1) * PIECE_VALUES[square.type];
    }
  }
  return balance;
}

function playUci(chess: Chess, uci: string) {
  return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] as PieceSymbol | undefined });
}

/** Material (in pawns) that counts as won, lost or sacrificed: at least the exchange */
const MATERIAL_THRESHOLD = 2;
/** Win-% a blunder loses at least: Chess.com's 0.20 expected points (Lichess's blunder is 15) */
const BLUNDER_MIN_LOSS = 20;

/** The opponent's errors after which a mistake (a loss of MISS_MIN_LOSS+) is a miss */
const CHANCE_GIVING: ReadonlySet<MoveClass> = new Set(['mistake', 'blunder', 'miss']);
/** Win-% a miss loses at least: an inaccuracy after the opponent's error stays an inaccuracy */
const MISS_MIN_LOSS = 10;
/** Win-% at which a position counts as winning: letting it be drawn by rule is a blunder */
const WINNING = 70;
/** How far to follow a line when looking for material won or lost */
const MAX_LINE_PLIES = 10;
/** Queens, rooks and minor pieces left (both sides together) at which the game counts as an endgame */
const ENDGAME_PIECES = 6;

/** Brilliant: the most win-% the move may lose */
const BRILLIANT_MAX_LOSS = 3.5;

/**
 * Exchange on one square, both sides capturing with their least valuable piece and each free to stop
 * when going on doesn't pay (static exchange evaluation). Starts with `first`, a capture by the side
 * to move in `chess`. Returns the mover's (`side`) material balance and its piece-only balance where
 * the exchange stops. `chess` is left unchanged.
 */
function exchangeOutcome(chess: Chess, first: { san: string; to: string }, side: Color) {
  const square = first.to;
  const balances: { total: number; pieces: number }[] = [];
  let made = 0;
  try {
    chess.move(first.san);
    made++;
    balances.push({ total: materialBalance(chess, side), pieces: materialBalance(chess, side, false) });
    for (;;) {
      const recaptures = chess
        .moves({ verbose: true })
        .filter((m) => m.to === square && m.captured)
        .sort((a, b) => PIECE_VALUES[a.piece] - PIECE_VALUES[b.piece]);
      if (recaptures.length === 0) break;
      chess.move(recaptures[0].san);
      made++;
      balances.push({ total: materialBalance(chess, side), pieces: materialBalance(chess, side, false) });
    }
  } finally {
    for (; made > 0; made--) chess.undo();
  }
  // Minimax from the end: after capture k the other side may stop (keep balances[k]) or go on.
  // Captures alternate starting with the opponent (index 0), so recaptures at odd indexes are the
  // mover's: the mover picks the better balance for itself, the opponent the worse one.
  let result = balances[balances.length - 1];
  for (let k = balances.length - 2; k >= 0; k--) {
    const moverDecides = k % 2 === 0; // after the opponent's capture k, the mover decides
    const stop = balances[k];
    result = moverDecides ? (stop.total >= result.total ? stop : result) : stop.total <= result.total ? stop : result;
  }
  return result;
}

/**
 * The most the side to move in `chess` can win (material and pieces only, from `mover`'s balance) by
 * an exchange on `square`, or nothing when no exchange there pays. `chess` is left unchanged.
 */
function bestGainOn(chess: Chess, square: string, mover: Color): { total: number; pieces: number } {
  const start = materialBalance(chess, mover);
  const startPieces = materialBalance(chess, mover, false);
  let best = { total: 0, pieces: 0 };
  for (const capture of chess.moves({ verbose: true }).filter((m) => m.to === square && m.captured)) {
    const outcome = exchangeOutcome(chess, capture, mover);
    const gain = { total: start - outcome.total, pieces: startPieces - outcome.pieces };
    if (gain.total > best.total || (gain.total === best.total && gain.pieces > best.pieces)) best = gain;
  }
  return best;
}

/**
 * Whether the move sacrifices a piece or the exchange, Chess.com style: afterwards the opponent can
 * capture a piece (knight, bishop, rook or queen) and come out of the exchange on that square ahead,
 * leaving the mover down in pieces by at least the exchange and down in material overall, compared
 * with before the move. Whether taking is actually good for the opponent doesn't matter; that the
 * move is sound is checked separately (its evaluation). Giving up only pawns doesn't count.
 *
 * A piece the opponent could already win as much on before their previous move (`previousFen`) is
 * not given up by this move, however long it has been hanging: e.g. 7.Bxh6 Qh4+ 8.Ng3 (the bishop
 * that took the knight on h6 is taken back a move late), or a piece offered earlier and still not
 * taken. A piece the opponent's last move attacked, or one this move leaves less defended, is.
 */
function isSacrifice(fenBefore: string, playedUci: string, previousFen?: string): boolean {
  const chess = new Chess(fenBefore);
  const mover = chess.turn();
  const start = materialBalance(chess, mover);
  const startPieces = materialBalance(chess, mover, false);
  try {
    playUci(chess, playedUci);
  } catch {
    return false;
  }
  let earlier: Chess | null = null;
  try {
    earlier = previousFen ? new Chess(previousFen) : null;
  } catch {
    earlier = null;
  }
  const captures = chess
    .moves({ verbose: true })
    .filter((m) => m.captured && m.captured !== 'p' && m.captured !== 'k');
  return captures.some((capture) => {
    const outcome = exchangeOutcome(chess, capture, mover);
    const gain = { total: start - outcome.total, pieces: startPieces - outcome.pieces };
    if (gain.pieces < MATERIAL_THRESHOLD || gain.total < 1) return false;
    if (!earlier) return true;
    // The same piece stood there when the opponent last moved: was it already theirs to win?
    const now = chess.get(capture.to);
    const before = earlier.get(capture.to);
    if (!before || before.type !== now?.type || before.color !== now.color) return true;
    const earlierGain = bestGainOn(earlier, capture.to, mover);
    return earlierGain.total < gain.total || earlierGain.pieces < gain.pieces;
  });
}

/**
 * Material balance of the side to move in `fen` after following `line`, taken at the last quiet
 * position: one not followed by a capture or promotion in the line (the end of the line counts as
 * quiet unless its last move captured). An exchange cut off by the window doesn't distort the result.
 */
function settledMaterial(fen: string, line: string[]): number {
  const chess = new Chess(fen);
  const side = chess.turn();
  let settled = materialBalance(chess, side);
  let balance = settled;
  let lastWasCapture = false;

  for (const uci of line.slice(0, MAX_LINE_PLIES)) {
    let move;
    try {
      move = playUci(chess, uci);
    } catch {
      break;
    }
    const isCapture = !!(move.captured || move.promotion);
    // The position before this move was quiet
    if (!isCapture) settled = balance;
    balance = materialBalance(chess, side);
    lastWasCapture = isCapture;
  }

  return lastWasCapture ? settled : balance;
}

function isEndgame(chess: Chess): boolean {
  let pieces = 0;
  for (const row of chess.board()) {
    for (const square of row) {
      if (square && square.type !== 'p' && square.type !== 'k') pieces++;
    }
  }
  return pieces <= ENDGAME_PIECES;
}

/**
 * A capture right back on the square where the opponent just captured: an obvious move,
 * never counted as the only move even when alternatives are much worse
 */
function isRecapture(previousMove: { to: string; captured?: string } | undefined, playedUci: string) {
  // The opponent's capturing piece stands on that square, so moving there captures it back
  return !!previousMove?.captured && playedUci.slice(2, 4) === previousMove.to;
}

/** The side to move gets mated (mate 0: already checkmated) */
const isMateAgainst = (score: StockfishScore) => score.type === 'mate' && score.value <= 0;
/** The same score from the other side's perspective */
const flipScore = (score: StockfishScore): StockfishScore =>
  score.type === 'mate' && score.value === 0 ? { type: 'mate', value: 1 } : { type: score.type, value: -score.value };

export interface MoveContext {
  /** Position before the move */
  fenBefore: string;
  playedUci: string;
  /** Evaluation before the move (side to move = mover) */
  before: PositionEval;
  /** Evaluation after the move (side to move = opponent) */
  after: PositionEval;
  /** The opponent's previous move, for recapture detection */
  previousMove?: { to: string; captured?: string };
  /**
   * Position before the opponent's previous move (the opponent to move), for sacrifices: a piece they
   * could already win there isn't sacrificed by this move
   */
  previousFen?: string;
  /** Classification of the opponent's previous move, for miss detection */
  previousClass?: MoveClass | null;
  /** The position after the move is drawn by rule (stalemate, threefold, insufficient material, 50 moves) */
  drawnAfter?: boolean;
  /** The move is opening theory (bookMoves in src/openings/book.ts) */
  inBook?: boolean;
}

/**
 * Win-% for the mover before and after the move, and the loss between them;
 * null when a position has no evaluation
 */
export function moveWinLoss({ playedUci, before, after }: Pick<MoveContext, 'playedUci' | 'before' | 'after'>) {
  if (!before.lines[0] || !after.lines[0]) return null;
  const winBefore = winPercent(before.lines[0].score);
  // When the played move is one of the engine's lines, take its value from that same search:
  // comparing two separate short searches adds their noise (e.g. 1...e5 flagged as inaccurate).
  // Otherwise use the evaluation after the move, flipped to the mover's perspective.
  const playedLine = before.lines.find((line) => line.pv[0] === playedUci);
  const winAfter = playedLine ? winPercent(playedLine.score) : 100 - winPercent(after.lines[0].score);
  return { winBefore, winAfter, loss: winBefore - winAfter, playedLine };
}

/** Whether the position before the move allowed only one legal move */
export function isForcedMove(fenBefore: string): boolean {
  return new Chess(fenBefore).moves().length === 1;
}

/** Classes that a book move keeps */
const ABOVE_BOOK: ReadonlySet<MoveClass | null> = new Set<MoveClass>(['blunder', 'mistake', 'miss']);

export function classifyMove(ctx: MoveContext): MoveClass | null {
  const moveClass = classifyByEngine(ctx);
  return ctx.inBook && !ABOVE_BOOK.has(moveClass) ? 'book' : moveClass;
}

function classifyByEngine(ctx: MoveContext): MoveClass | null {
  const { fenBefore, playedUci, before, after, previousMove, previousFen, previousClass, drawnAfter } = ctx;
  if (isForcedMove(fenBefore)) return 'forced';
  const winLoss = moveWinLoss(ctx);
  if (!winLoss) return null;
  const { winBefore, winAfter, loss, playedLine } = winLoss;

  const position = new Chess(fenBefore);
  const mover = position.turn();
  const isBest = before.lines[0].pv[0] === playedUci;
  const alternative = before.lines.find((line) => line.pv[0] !== playedUci);
  const alternativeWin = alternative && winPercent(alternative.score);

  // Special moves: the position isn't lost, and the alternatives aren't already crushing (then any
  // move wins and nothing is special)
  if (alternativeWin !== undefined && winAfter >= 50 && alternativeWin <= 97) {
    const isOnlyStrong = winAfter - alternativeWin >= 10;
    // Brilliant: a sacrifice losing little. In the endgame it must be the only strong move; when
    // already well ahead in material, it must not lower the evaluation at all
    const stageAllows = isEndgame(position) ? isOnlyStrong : true;
    const materialAllows = materialBalance(position, mover) <= MATERIAL_THRESHOLD || loss <= 1e-9;
    if (loss <= BRILLIANT_MAX_LOSS && stageAllows && materialAllows && isSacrifice(fenBefore, playedUci, previousFen)) {
      return 'brilliant';
    }
    // Only move: keeps the evaluation (as best/excellent) while every alternative is much worse
    if (loss <= 2 && isOnlyStrong && !isRecapture(previousMove, playedUci)) return 'only';
  }

  if (isBest) return 'best';
  if (loss < 2) return 'excellent';
  if (loss < 5) return 'good';

  // Material and mate along the best line and the played one
  const bestLine = before.lines[0];
  const playedScore = playedLine ? playedLine.score : flipScore(after.lines[0].score);
  const playedPv = playedLine ? playedLine.pv : [playedUci, ...after.lines[0].pv];
  const startMaterial = materialBalance(position, mover);
  const bestMaterial = settledMaterial(fenBefore, bestLine.pv);
  const playedMaterial = settledMaterial(fenBefore, playedPv);

  // The mover's own material, what the move shouldn't give up: the material now, counting back a
  // piece the opponent just took (it can be taken back), but no more than the best line keeps (a piece
  // lost whatever is played isn't given up by this move; material the opponent offered isn't own)
  const justTaken = previousMove?.captured ? (PIECE_VALUES[previousMove.captured as PieceSymbol] ?? 0) : 0;
  const ownMaterial = Math.min(bestMaterial, startMaterial + justTaken);
  const givesUpMaterial = ownMaterial - playedMaterial >= MATERIAL_THRESHOLD;

  // Blunder: a big loss that gives up own material, allows a mate that wasn't coming anyway, or lets
  // a winning position be drawn by rule. A big loss without any of these, however big (a position
  // only getting worse), is a mistake, as on Chess.com
  const allowsMate = isMateAgainst(playedScore) && !isMateAgainst(bestLine.score);
  const allowsDraw = !!drawnAfter && winBefore >= WINNING;
  if (loss >= BLUNDER_MIN_LOSS && (givesUpMaterial || allowsMate || allowsDraw)) return 'blunder';

  // Miss: the opponent's error (a mistake, blunder or miss) gave a chance, and this move let it go
  // with a mistake's loss (a smaller one stays an inaccuracy); a blunder stays a blunder
  if (loss >= MISS_MIN_LOSS && previousClass && CHANCE_GIVING.has(previousClass)) return 'miss';

  if (loss < 10) return 'inaccuracy';
  return 'mistake';
}

/**
 * Evaluation of a finished position, which the engine doesn't analyze: no legal moves, or (`drawn`)
 * the game's final position drawn by rule (repetition, insufficient material, 50 moves), which the
 * engine would otherwise score as if play went on
 */
export function terminalEval(fen: string, drawn = false): PositionEval | null {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) return { lines: [{ score: { type: 'mate', value: 0 }, pv: [] }] };
  if (chess.isStalemate() || drawn) return { lines: [{ score: { type: 'cp', value: 0 }, pv: [] }] };
  return null;
}
