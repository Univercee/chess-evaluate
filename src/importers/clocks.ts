/**
 * Clock times recorded in a PGN: `{[%clk 0:02:59.9]}` after each move (Chess.com always,
 * Lichess when exported with clocks=true) and the starting time from the TimeControl header
 * ("180+2", or "1/86400" for daily games, which has no starting clock).
 */
export interface GameClocks {
  /** Starting time in seconds, when the time control has one */
  initial: number | null;
  /** Time left (seconds) for the mover after each ply (index = ply - 1) */
  afterPly: number[];
}

const CLOCK = /\[%clk\s+(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)\]/g;

/** Clocks of a game, or null when the PGN has no clock comments */
export function parseClocks(pgn: string): GameClocks | null {
  // Clock comments sit in the movetext, after the headers
  const movetext = pgn.replace(/^\s*(\[[^\]]*\]\s*)+/, '');
  const afterPly = [...movetext.matchAll(CLOCK)].map(
    ([, h, m, s]) => Number(h) * 3600 + Number(m) * 60 + Number(s)
  );
  if (afterPly.length === 0) return null;

  const timeControl = pgn.match(/\[TimeControl\s+"(\d+)(?:\+\d+)?"\]/);
  return { initial: timeControl ? Number(timeControl[1]) : null, afterPly };
}

/**
 * Time left for a side at the position after `moveIndex` plies; null when unknown.
 * `offset` is 1 when the game starts with Black to move (see startPosition.ts).
 */
export function clockAt(clocks: GameClocks, color: 'w' | 'b', moveIndex: number, offset = 0): number | null {
  // White plays the even indexes (0, 2, 4…, shifted by offset); take that side's last move at or before moveIndex
  let index = moveIndex - 1;
  if (index >= 0 && ((index + offset) % 2 === 0) !== (color === 'w')) index--;
  if (index < 0) return clocks.initial;
  return clocks.afterPly[index] ?? null;
}

/** "1:05:09", "2:59", or "0:09.5" under 10 seconds (when tenths are recorded) */
export function formatClock(seconds: number): string {
  const whole = Math.floor(seconds);
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;
  const ss = String(s).padStart(2, '0');
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${ss}`;
  if (seconds < 10 && seconds !== whole) return `${m}:${ss}.${Math.floor((seconds - whole) * 10)}`;
  return `${m}:${ss}`;
}
