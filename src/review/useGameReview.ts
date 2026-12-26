import { useEffect, useState } from 'react';
import { Chess } from 'chess.js';
import {
  classifyMove,
  EngineLine,
  isForcedMove,
  MoveClass,
  moveWinLoss,
  PositionEval,
  terminalEval,
  winPercent,
} from './classify';
import { moveFacts, MoveFacts } from './moveFacts';
import { cacheKeyFor, getCachedReview, setCachedReview } from './reviewCache';
import { bookMoves, loadBookTree } from '../openings/book';
import { deviceInfo, reviewWorkerCount } from './workers';

export interface GameReview {
  /** Classification per game move (index = ply - 1); null until evaluated */
  classes: (MoveClass | null)[];
  /** Win-% lost per game move (index = ply - 1); null for forced moves and until evaluated */
  losses: (number | null)[];
  /** White's win-% per position (index = ply, 0 = start); null until evaluated */
  whiteWin: (number | null)[];
  /** Engine's best move per game move, in the position before it (index = ply - 1) */
  bestMoves: ({ uci: string; san: string } | null)[];
  /** Facts about each game move for Shade's reaction (src/review/moveFacts.ts; index = ply - 1); null when none */
  facts: (MoveFacts | null)[];
  /** Positions evaluated so far, out of moves + 1 */
  evaluated: number;
  total: number;
  isRunning: boolean;
  error: boolean;
}

/**
 * Three lines: the best move, the best alternative ("only move" detection), and more chances that
 * the played move is scored within the same search (see classifyMove)
 */
const MULTI_PV = 3;
/**
 * Per-position search limit. A node budget (not time) plus a cleared hash (ucinewgame) makes the
 * review reproducible regardless of machine load: about 0.5 s per position (depth ~14) with
 * Stockfish 19 Lite, about 1-7 s with the legacy 2018 build.
 */
const GO_COMMAND = 'go nodes 300000';
/** Progress re-renders at most this often while several workers finish positions */
const PUBLISH_MS = 120;
/** The opening tables not loaded in this time (a stalled request): the review goes on without book moves */
const BOOK_TIMEOUT_MS = 15_000;

const timeout = (ms: number) => new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));

/**
 * The UCI position of a game's ply: from the start with the moves played, not as a bare FEN, so the
 * engine knows earlier positions and sees draws by repetition
 */
export function positionCommand(startFen: string | undefined, ucis: string[]): string {
  const start = startFen ? `fen ${startFen}` : 'startpos';
  return ucis.length ? `position ${start} moves ${ucis.join(' ')}` : `position ${start}`;
}

/**
 * A line's moves, made whole again: when the node limit stops an iteration, Stockfish prints the line it
 * was searching as a bound with only its first move or two. A longer line printed before for the same
 * position that starts with those moves is used instead (the score stays the latest one). `known` holds
 * the latest line printed for the position per first move; this adds `pv` to it.
 */
export function wholeLine(pv: string[], known: Map<string, string[]>): string[] {
  const first = pv[0];
  if (first === undefined) return pv;
  const before = known.get(first);
  if (before && before.length > pv.length && pv.every((move, i) => before[i] === move)) return before;
  known.set(first, pv);
  return pv;
}

const EMPTY: GameReview = { classes: [], losses: [], whiteWin: [], bestMoves: [], facts: [], evaluated: 0, total: 0, isRunning: false, error: false };

/** Whether this game already has a finished review with this engine (shown without starting one) */
export function hasCachedReview(moves: string[], engineUrl: string, startFen?: string): boolean {
  return getCachedReview(cacheKeyFor(engineUrl, moves, startFen)) !== undefined;
}

/**
 * Classify every move of a game with dedicated engine workers (several at once, see
 * reviewWorkerCount), separate from the live analysis. Results arrive progressively; the review
 * restarts whenever `moves` or the engine changes.
 */
export function useGameReview(moves: string[] | null, engineUrl: string, startFen?: string): GameReview {
  const [review, setReview] = useState<GameReview>(EMPTY);

  useEffect(() => {
    if (!moves || moves.length === 0) {
      setReview(EMPTY);
      return;
    }

    const cacheKey = cacheKeyFor(engineUrl, moves, startFen);
    const cached = getCachedReview(cacheKey);
    if (cached) {
      setReview(cached);
      return;
    }

    // Positions and moves of the game
    const chess = new Chess(startFen);
    const fens = [chess.fen()];
    const history: { uci: string; to: string; captured?: string }[] = [];
    for (const san of moves) {
      const move = chess.move(san);
      history.push({ uci: move.from + move.to + (move.promotion ?? ''), to: move.to, captured: move.captured });
      fens.push(chess.fen());
    }
    // The game's final position drawn by rule (stalemate, threefold, insufficient material, 50 moves),
    // which needs the game's history (a FEN alone can't tell a repetition)
    const drawnAtEnd = chess.isDraw();

    // Which moves are opening theory; undefined while the tables load (moves are classified after that).
    // Theory starts from the standard position, so a game from a set-up one has none
    let inBook: boolean[] | undefined = startFen ? [] : undefined;
    let bookFailed = false;

    const total = fens.length;
    const evals: (PositionEval | null)[] = new Array(total).fill(null);
    const classes: (MoveClass | null)[] = new Array(moves.length).fill(null);
    const losses: (number | null)[] = new Array(moves.length).fill(null);
    const whiteWin: (number | null)[] = new Array(total).fill(null);
    const bestMoves: GameReview['bestMoves'] = new Array(moves.length).fill(null);
    const facts: GameReview['facts'] = new Array(moves.length).fill(null);
    let current: GameReview = {
      classes,
      losses,
      whiteWin,
      bestMoves,
      facts,
      evaluated: 0,
      total,
      isRunning: true,
      error: false,
    };
    setReview(current);

    const publish = (patch: Partial<GameReview>) => {
      current = {
        ...current,
        ...patch,
        classes: [...classes],
        losses: [...losses],
        whiteWin: [...whiteWin],
        bestMoves: [...bestMoves],
        facts: [...facts],
      };
      setReview(current);
    };

    // Classify moves in game order as soon as both of their positions are evaluated: the workers
    // finish positions out of order, and a move's class needs the previous move's (miss detection)
    let nextPly = 1;
    const classifyReady = () => {
      if (!inBook) return;
      while (nextPly <= moves.length && evals[nextPly - 1] && evals[nextPly]) {
        const ply = nextPly++;
        const before = evals[ply - 1]!;
        const context = {
          fenBefore: fens[ply - 1],
          playedUci: history[ply - 1].uci,
          before,
          after: evals[ply]!,
          previousMove: history[ply - 2],
          previousFen: ply >= 2 ? fens[ply - 2] : undefined,
          previousClass: classes[ply - 2],
          previousBefore: (ply >= 2 && evals[ply - 2]) || undefined,
          inBook: inBook[ply - 1],
        };
        classes[ply - 1] = classifyMove(context);
        losses[ply - 1] = isForcedMove(context.fenBefore) ? null : moveWinLoss(context)?.loss ?? null;
        const best = before.lines[0]?.pv[0];
        bestMoves[ply - 1] = best ? { uci: best, san: uciToSan(fens[ply - 1], best) } : null;
        facts[ply - 1] = moveFacts(context, classes[ply - 1], ply - 1);
      }
    };

    let cancelled = false;
    const workers: Worker[] = [];
    const stopAll = () => {
      cancelled = true;
      if (publishTimer !== undefined) clearTimeout(publishTimer);
      for (const worker of workers) worker.terminate();
    };

    // Several workers finish positions in quick succession: re-render at most every PUBLISH_MS
    let done = 0;
    let publishTimer: ReturnType<typeof setTimeout> | undefined;
    const publishProgress = () => {
      if (publishTimer !== undefined) return;
      publishTimer = setTimeout(() => {
        publishTimer = undefined;
        if (!cancelled) publish({ evaluated: done });
      }, PUBLISH_MS);
    };

    const finishPosition = (index: number, evaluation: PositionEval) => {
      evals[index] = evaluation;
      const top = evaluation.lines[0];
      if (top) {
        // Scores are relative to the side to move; the graph shows White's chances
        const win = winPercent(top.score);
        whiteWin[index] = fens[index].split(' ')[1] === 'w' ? win : 100 - win;
      }
      classifyReady();
      done++;
      if (done < total) {
        publishProgress();
        return;
      }
      finishReview();
    };

    // Once every position is evaluated and the opening tables have loaded (or failed to)
    const finishReview = () => {
      if (done < total || !inBook) return;
      stopAll();
      publish({ evaluated: done, isRunning: false });
      // Without the tables the review has no book moves: the next one tries again
      if (!bookFailed) setCachedReview(cacheKey, current);
    };

    if (!inBook) {
      Promise.race([loadBookTree(), timeout(BOOK_TIMEOUT_MS)])
        .then((tree) => bookMoves(tree, moves))
        .catch(() => {
          bookFailed = true;
          return [];
        })
        .then((result: boolean[]) => {
          if (cancelled) return;
          inBook = result;
          classifyReady();
          if (done < total) publishProgress();
          else finishReview();
        });
    }

    // The next position no worker has taken yet; positions without a search (mate, stalemate, the
    // game's final position drawn by rule) are scored on the spot
    let nextIndex = 0;
    const takePosition = (): number | undefined => {
      while (nextIndex < total) {
        const index = nextIndex++;
        const terminal = terminalEval(fens[index], index === total - 1 && drawnAtEnd);
        if (!terminal) return index;
        finishPosition(index, terminal);
        if (cancelled) return undefined;
      }
      return undefined;
    };

    const runWorker = (worker: Worker) => {
      let index = -1;
      // Latest line per multipv of the search in progress, and the last complete batch
      let pending: EngineLine[] = [];
      let pendingDepth = 0;
      let complete: EngineLine[] = [];
      // Lines to expect per batch: fewer when the position has fewer legal moves
      let expectedLines = MULTI_PV;
      // Lines printed for the position so far, to make a cut-short one whole (wholeLine)
      let known = new Map<string, string[]>();

      const startPosition = () => {
        if (cancelled) return;
        const next = takePosition();
        if (next === undefined) {
          // Nothing left for this one; the others finish their positions
          if (!cancelled) worker.terminate();
          return;
        }
        index = next;
        pending = [];
        pendingDepth = 0;
        complete = [];
        known = new Map();
        expectedLines = Math.min(MULTI_PV, new Chess(fens[index]).moves().length);
        worker.postMessage('ucinewgame');
        worker.postMessage(positionCommand(startFen, history.slice(0, index).map((move) => move.uci)));
        worker.postMessage(GO_COMMAND);
      };

      worker.onmessage = (e) => {
        if (cancelled) return;
        const line = String(e.data);

        if (line === 'readyok') {
          startPosition();
          return;
        }

        if (line.startsWith('info') && line.includes(' pv ')) {
          const depth = Number(line.match(/ depth (\d+)/)?.[1]);
          const multipv = Number(line.match(/ multipv (\d+)/)?.[1] ?? 1);
          const score = line.match(/ score (cp|mate) (-?\d+)/);
          const pv = wholeLine(line.split(' pv ')[1]?.trim().split(' ') ?? [], known);
          // "mate 0" with a pv is a placeholder for a line not searched yet
          if (!score || (score[1] === 'mate' && score[2] === '0')) return;

          if (depth !== pendingDepth) {
            pending = [];
            pendingDepth = depth;
          }
          pending[multipv - 1] = { score: { type: score[1] as 'cp' | 'mate', value: Number(score[2]) }, pv };
          // Keep the last batch that has every line: a batch cut by the node limit mixes depths
          if (pending.filter(Boolean).length === expectedLines) complete = pending.filter(Boolean);
          return;
        }

        if (line.startsWith('bestmove') && index >= 0) {
          finishPosition(index, { lines: complete.length ? complete : pending.filter(Boolean) });
          startPosition();
        }
      };

      worker.onerror = () => {
        if (cancelled) return;
        stopAll();
        publish({ isRunning: false, error: true });
      };

      worker.postMessage('uci');
      worker.postMessage(`setoption name MultiPV value ${MULTI_PV}`);
      worker.postMessage('isready');
    };

    const count = reviewWorkerCount(total, deviceInfo());
    for (let i = 0; i < count; i++) {
      try {
        workers.push(new Worker(engineUrl));
      } catch {
        break;
      }
    }
    if (workers.length === 0) {
      publish({ isRunning: false, error: true });
      return;
    }
    workers.forEach(runWorker);

    return stopAll;
  }, [moves, engineUrl, startFen]);

  return review;
}

/** SAN of a UCI move in the given position (the UCI string itself if it doesn't parse) */
function uciToSan(fen: string, uci: string): string {
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
  } catch {
    return uci;
  }
}
