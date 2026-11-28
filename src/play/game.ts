import { Chess, Color } from 'chess.js';

/**
 * Game state of the Play screen and its rules, without React: the clock (charging thinking time,
 * increments, each side's first move free), timeouts (canMate) and the %clk values for the PGN.
 * PlayScreen keeps a PlayGame in state and updates it with these functions.
 */

export type Mode = 'bot' | 'self';
export type ColorChoice = Color | 'random';

/** Minutes + increment, in seconds */
export interface TimeControl {
  base: number;
  inc: number;
}

/** Clock choices; null = no clock */
export const TIME_CONTROLS: (TimeControl | null)[] = [
  null,
  { base: 60, inc: 0 },
  { base: 180, inc: 0 },
  { base: 180, inc: 2 },
  { base: 300, inc: 0 },
  { base: 600, inc: 0 },
  { base: 900, inc: 10 },
  { base: 1800, inc: 0 },
];
export const timeControlLabel = (tc: TimeControl | null) => (tc ? `${tc.base / 60}+${tc.inc}` : '∞');

export interface PlayGame {
  /** Increments on every new game, so a late bot move of an old game is dropped */
  id: number;
  mode: Mode;
  /** The human's side against the bot */
  playerColor: Color;
  level: number;
  /** SAN moves played so far */
  moves: string[];
  /** Side that resigned */
  resigned: Color | null;
  timeControl: TimeControl | null;
  /** Time left per side (ms) when its current turn started */
  clocks: Record<Color, number>;
  /** When the side to move's clock started; null while clocks don't run (each side's first move, game over) */
  turnStart: number | null;
  /** Mover's time left (ms) after each move, for the PGN's %clk comments */
  clockAfterPly: number[];
  /** Side whose time ran out */
  flagged: Color | null;
}

export function replay(moves: string[]) {
  // Replayed (not built from a FEN) to keep the history for threefold repetition
  const chess = new Chess();
  for (const move of moves) chess.move(move);
  return chess;
}

export function newGame(id: number, mode: Mode, color: ColorChoice, level: number, timeControl: TimeControl | null): PlayGame {
  const playerColor = color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : color;
  const base = (timeControl?.base ?? 0) * 1000;
  return {
    id,
    mode,
    playerColor,
    level,
    moves: [],
    resigned: null,
    timeControl,
    clocks: { w: base, b: base },
    turnStart: null,
    clockAfterPly: [],
    flagged: null,
  };
}

export const sideToMoveAfter = (moves: string[]): Color => (moves.length % 2 === 0 ? 'w' : 'b');
export const opponent = (color: Color): Color => (color === 'w' ? 'b' : 'w');

/**
 * The game after `san` is played at the end: with a clock, the mover's thinking time is charged and
 * the increment added. Each side's first move is free; the clocks start after Black's first move.
 */
export function addMove(g: PlayGame, san: string, now = Date.now()): PlayGame {
  const moves = [...g.moves, san];
  if (!g.timeControl) return { ...g, moves };
  const mover = sideToMoveAfter(g.moves);
  const clocks = { ...g.clocks };
  if (g.turnStart !== null) clocks[mover] = Math.max(0, clocks[mover] - (now - g.turnStart)) + g.timeControl.inc * 1000;
  return { ...g, moves, clocks, clockAfterPly: [...g.clockAfterPly, clocks[mover]], turnStart: moves.length >= 2 ? now : null };
}

/** Whether a side has material to mate with at all (a lone minor piece can't): decides a timeout */
export function canMate(chess: Chess, color: Color): boolean {
  let minors = 0;
  for (const row of chess.board()) {
    for (const piece of row) {
      if (!piece || piece.color !== color) continue;
      if (piece.type === 'p' || piece.type === 'r' || piece.type === 'q') return true;
      if (piece.type === 'n' || piece.type === 'b') minors++;
    }
  }
  return minors >= 2;
}

/** "0:02:59.9" for a PGN %clk comment */
export function pgnClock(ms: number) {
  const tenths = Math.floor(ms / 100);
  const h = Math.floor(tenths / 36000);
  const m = Math.floor((tenths % 36000) / 600);
  const s = (tenths % 600) / 10;
  return `${h}:${String(m).padStart(2, '0')}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}
