import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Bot strength. From 1350 up Stockfish weakens itself to a target Elo (UCI_LimitStrength +
 * UCI_Elo; its minimum is 1320). Below that it can't, so the weakest levels use Skill Level 0-3 with
 * a shallow depth instead: their Elo labels are rough.
 */
export interface BotLevel {
  elo: number;
  /** Approximate (no UCI_Elo below 1350) */
  approximate?: boolean;
  /** Skill Level 0-20 instead of UCI_Elo */
  skill?: number;
  depth?: number;
  movetime: number;
}

export const BOT_LEVELS: BotLevel[] = [
  { elo: 400, approximate: true, skill: 0, depth: 1, movetime: 200 },
  { elo: 700, approximate: true, skill: 0, depth: 4, movetime: 300 },
  { elo: 1000, approximate: true, skill: 3, depth: 6, movetime: 500 },
  { elo: 1350, movetime: 800 },
  { elo: 1600, movetime: 800 },
  { elo: 1900, movetime: 1000 },
  { elo: 2200, movetime: 1000 },
  { elo: 2500, movetime: 1000 },
  { elo: 2850, movetime: 1000 },
];

export const DEFAULT_BOT_LEVEL = 3;

/**
 * A Stockfish worker that plays moves. One search at a time: a new request (or stop) interrupts the
 * running one and waits for its "bestmove" before starting, because this engine build would otherwise
 * report the stopped search's move after the new one (see useStockfish).
 */
export function useBot(engineUrl: string) {
  const workerRef = useRef<Worker | null>(null);
  // Resolves the running search; replaced by a no-op result when the search is stopped
  const currentRef = useRef<((move: string | null) => void) | null>(null);
  // Settles when the running search has reported its bestmove
  const idleRef = useRef<Promise<void>>(Promise.resolve());
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    setIsReady(false);
    setError(false);
    let worker: Worker;
    try {
      worker = new Worker(engineUrl);
    } catch {
      setError(true);
      return;
    }
    workerRef.current = worker;
    worker.onmessage = (e) => {
      const line = String(e.data);
      if (line === 'readyok') setIsReady(true);
      if (line.startsWith('bestmove')) {
        const resolve = currentRef.current;
        currentRef.current = null;
        const move = line.split(' ')[1];
        resolve?.(move && move !== '(none)' ? move : null);
      }
    };
    worker.onerror = () => setError(true);
    worker.postMessage('uci');
    worker.postMessage('isready');
    return () => {
      worker.terminate();
      workerRef.current = null;
      // A pending request never gets its move
      currentRef.current?.(null);
      currentRef.current = null;
      idleRef.current = Promise.resolve();
    };
  }, [engineUrl]);

  /** Interrupt the running search; its move is dropped (the request resolves with null) */
  const stop = useCallback(() => {
    const resolve = currentRef.current;
    if (!resolve || !workerRef.current) return;
    currentRef.current = () => resolve(null);
    workerRef.current.postMessage('stop');
  }, []);

  /** Clear the engine's memory of earlier games */
  const newGame = useCallback(() => {
    stop();
    workerRef.current?.postMessage('ucinewgame');
  }, [stop]);

  /**
   * The bot's move (UCI) after `moves` (UCI, from the starting position), or null if interrupted.
   * The whole move list is sent so the engine knows about repetitions.
   */
  const think = useCallback(
    async (moves: string[], level: BotLevel): Promise<string | null> => {
      stop();
      await idleRef.current;
      const worker = workerRef.current;
      if (!worker) return null;

      let settle!: () => void;
      idleRef.current = new Promise((resolve) => (settle = resolve));
      return new Promise((resolve) => {
        currentRef.current = (move) => {
          settle();
          resolve(move);
        };
        if (level.skill !== undefined) {
          worker.postMessage('setoption name UCI_LimitStrength value false');
          worker.postMessage(`setoption name Skill Level value ${level.skill}`);
        } else {
          worker.postMessage('setoption name Skill Level value 20');
          worker.postMessage('setoption name UCI_LimitStrength value true');
          worker.postMessage(`setoption name UCI_Elo value ${level.elo}`);
        }
        worker.postMessage(`position startpos${moves.length ? ` moves ${moves.join(' ')}` : ''}`);
        worker.postMessage(level.depth ? `go depth ${level.depth} movetime ${level.movetime}` : `go movetime ${level.movetime}`);
      });
    },
    [stop]
  );

  return { isReady, error, think, stop, newGame };
}
