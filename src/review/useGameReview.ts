import { useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { EngineLine, MoveClass, PositionEval, terminalEval, winPercent } from './evaluation';
import { isRetryable, MoveReactions, requestReview, serverVersion, SideSummary } from './api';
import type { GameOutcome } from '../outcome';
import { outcomeFromResult } from '../outcome';
import { getGameResult, type GameResult } from '../gameResult';
import { cacheKeyFor, dropReviewsNotOf, getCachedReview, setCachedReview } from './reviewCache';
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
  /** The move's comment in each language (the tactic it allows, misses or plays); null when none */
  comments: (Record<'en' | 'ru' | 'zh', string> | null)[];
  /** The comment names the best move already: "Best was …" is left out */
  bestInComment: boolean[];
  /** Shade's reaction per game move (src/review/mascot.ts, shownReaction) */
  reactions: MoveReactions[];
  /** Accuracy and game rating per side; null until the review is complete */
  sides: { w: SideSummary; b: SideSummary } | null;
  /** The review server's rules version it was made with */
  version?: number;
  /** Positions evaluated so far, out of moves + 1 */
  evaluated: number;
  total: number;
  isRunning: boolean;
  error: boolean;
}

/**
 * Three lines: the best move, the best alternative ("only move" detection), and more chances that
 * the played move is scored within the same search (the review server reads it from there)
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

/** A failed request to the review server (a network error, the server restarting) is sent again this
 *  many times, this long apart, before the review fails */
const RETRIES = 1;
const RETRY_MS = 3000;

/** Engine lines of games whose review request failed, per game (newest last): Start sends them again
 *  instead of searching the game again. Memory only, a few games: they are large */
const searched = new Map<string, PositionEval[]>();
const SEARCHED_KEEP = 3;
function rememberSearch(key: string, evals: PositionEval[]) {
  searched.delete(key);
  searched.set(key, evals);
  while (searched.size > SEARCHED_KEEP) searched.delete(searched.keys().next().value!);
}

/** A final position that ends the game by itself, not only when a player claims it */
export function endsByItself(result: GameResult): boolean {
  return result.message !== 'result.threefold' && result.message !== 'result.fiftyMoves';
}

/**
 * A line's moves, made whole again: when the node limit stops an iteration, Stockfish prints the line it
 * was searching as a bound with only its first move or two. A longer line printed before for the same
 * position that starts with those moves is used instead (the score stays the latest one). `known` holds
 * the latest line printed for the position per first move; this adds `pv` to it.
 *
 * It extends any shorter line, not only bounds: an exact line cut short (a hash hit, a repetition) gets
 * the older line's tail too, which the latest search may no longer play. Measured on 13 games (491
 * positions): the lines sent differed in 25 positions, only past their 16th ply, and no class, best move
 * or comment changed; extending only bounds would change the requests (CACHE_VERSION, e2e/reviews.json,
 * the home page's game) for nothing, so it stays.
 */
export function wholeLine(pv: string[], known: Map<string, string[]>): string[] {
  const first = pv[0];
  if (first === undefined) return pv;
  const before = known.get(first);
  if (before && before.length > pv.length && pv.every((move, i) => before[i] === move)) return before;
  known.set(first, pv);
  return pv;
}

const EMPTY: GameReview = {
  classes: [],
  losses: [],
  whiteWin: [],
  bestMoves: [],
  comments: [],
  bestInComment: [],
  reactions: [],
  sides: null,
  evaluated: 0,
  total: 0,
  isRunning: false,
  error: false,
};

/** What the review server needs besides the game: read when the review is sent (they don't restart it) */
export interface ReviewExtras {
  /** How the game ended, when recorded (a finished final position tells it by itself) */
  outcome?: GameOutcome;
  /** The players' platform ratings, which the game rating is anchored on */
  ratings?: { w?: number; b?: number };
  /** A review shown from the cache turned out to be made with other server rules: it is dropped and
   *  the game counts as not reviewed (the caller stops requesting it, so Start shows again) */
  onStale?: () => void;
}

/** Whether this game already has a finished review with this engine (shown without starting one) */
export function hasCachedReview(moves: string[], engineUrl: string, startFen?: string): boolean {
  return getCachedReview(cacheKeyFor(engineUrl, moves, startFen)) !== undefined;
}

/**
 * Review a game: dedicated engine workers (several at once, see reviewWorkerCount), separate from the
 * live analysis, search every position; the evaluation graph fills in as they go. Then the game and its
 * engine lines go to the review server (src/review/api.ts), which classifies the moves and writes the
 * comments and Shade's reactions. The review restarts whenever `moves` or the engine changes.
 */
export function useGameReview(moves: string[] | null, engineUrl: string, startFen?: string, extras: ReviewExtras = {}): GameReview {
  const [review, setReview] = useState<GameReview>(EMPTY);
  const extrasRef = useRef(extras);
  extrasRef.current = extras;

  useEffect(() => {
    if (!moves || moves.length === 0) {
      setReview(EMPTY);
      return;
    }

    const cacheKey = cacheKeyFor(engineUrl, moves, startFen);
    const cached = getCachedReview(cacheKey);
    if (cached) {
      setReview(cached);
      // The server's rules may have changed since: the version is asked once per page load, and may not
      // have come yet (unknown while the server can't be reached: the review stays)
      let stale = false;
      serverVersion().then((version) => {
        if (stale || version === null || version === cached.version) return;
        dropReviewsNotOf(version);
        setReview(EMPTY);
        extrasRef.current.onStale?.();
      });
      return () => {
        stale = true;
      };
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
    const finalResult = getGameResult(chess, chess.isThreefoldRepetition());

    // Which moves are opening theory; undefined while the tables load (the review is sent after that).
    // Theory starts from the standard position, so a game from a set-up one has none
    let inBook: boolean[] | undefined = startFen ? [] : undefined;
    let bookFailed = false;

    const total = fens.length;
    const evals: (PositionEval | null)[] = new Array(total).fill(null);
    const whiteWin: (number | null)[] = new Array(total).fill(null);
    let current: GameReview = {
      ...EMPTY,
      classes: new Array(moves.length).fill(null),
      losses: new Array(moves.length).fill(null),
      bestMoves: new Array(moves.length).fill(null),
      whiteWin,
      total,
      isRunning: true,
    };
    setReview(current);

    const publish = (patch: Partial<GameReview>) => {
      current = { ...current, whiteWin: [...whiteWin], ...patch };
      setReview(current);
    };

    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const workers: Worker[] = [];
    const aborter = new AbortController();
    const stopWorkers = () => {
      if (publishTimer !== undefined) clearTimeout(publishTimer);
      for (const worker of workers) worker.terminate();
    };
    const stopAll = () => {
      cancelled = true;
      stopWorkers();
      clearTimeout(retryTimer);
      aborter.abort();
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
      done++;
      if (done < total) {
        publishProgress();
        return;
      }
      finishReview();
    };

    // Once every position is evaluated and the opening tables have loaded (or failed to): the server
    // reviews the game
    let sent = false;
    const finishReview = () => {
      if (done < total || !inBook || sent) return;
      sent = true;
      stopWorkers();
      publish({ evaluated: done });
      const { ratings } = extrasRef.current;
      // How the game ended: a mate, a stalemate or dead material on the board end it whatever was
      // recorded; a repetition or the fifty-move rule only when nothing was (a draw there may go unclaimed)
      const recorded = extrasRef.current.outcome;
      const outcome = finalResult && (endsByItself(finalResult) || !recorded) ? outcomeFromResult(finalResult) : recorded;
      // Kept until the server answers: a failed request sent again (Start) doesn't search the game again
      rememberSearch(cacheKey, evals as PositionEval[]);
      const request = { startFen, moves, evals: evals as PositionEval[], inBook: bookFailed ? null : inBook, outcome, ratings };
      const send = (retries: number) =>
        requestReview(request, aborter.signal)
          .then(({ version, ...result }) => {
            if (cancelled) return;
            publish({ ...result, version, isRunning: false });
            // Without the tables the review has no book moves: the next one tries again
            if (!bookFailed) {
              setCachedReview(cacheKey, current);
              searched.delete(cacheKey);
            }
          })
          .catch((error: unknown) => {
            if (cancelled) return;
            if (retries > 0 && isRetryable(error)) retryTimer = setTimeout(() => send(retries - 1), RETRY_MS);
            else publish({ isRunning: false, error: true });
          });
      send(RETRIES);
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

    // Searched before (the request failed): straight to the server
    const known = searched.get(cacheKey);
    if (known && known.length === total) {
      known.forEach((evaluation, index) => finishPosition(index, evaluation));
      return stopAll;
    }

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
