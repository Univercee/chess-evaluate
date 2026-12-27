import { Chess } from 'chess.js';
import { BOARD_ANIMATION_MS } from '../components/boardConfig';
import type { CommentLine } from './api';

/**
 * The lines a move's comment tells about (the tactic it allows, misses or plays), shown on the analysis
 * board by the comment's button: one after another, move by move, each from its own position of the game.
 * The line is a variation in the move list, stepped through by hand too, which pauses it. App keeps where
 * it is; the game's shown move doesn't change meanwhile.
 */
export interface LinePlayback {
  lines: CommentLine[];
  /** The line on the board */
  line: number;
  /** Its moves played so far */
  step: number;
  /** It goes on by itself; paused otherwise, as after the last move */
  playing: boolean;
}

/** On a line's starting position, between its moves, and on its last position before the next line */
const START_MS = 700;
const STEP_MS = BOARD_ANIMATION_MS + 900;
const NEXT_LINE_MS = 2500;

/** The comment's lines that can be played: each legal from the game's position (`fens`) it starts at */
export function playableLines(lines: CommentLine[] | undefined, fens: string[]): CommentLine[] {
  return (lines ?? []).filter(({ ply, moves }) => {
    if (!fens[ply] || moves.length === 0) return false;
    try {
      const chess = new Chess(fens[ply]);
      for (const san of moves) chess.move(san);
      return true;
    } catch {
      return false;
    }
  });
}

export function startPlayback(lines: CommentLine[]): LinePlayback | null {
  return lines.length > 0 ? { lines, line: 0, step: 0, playing: true } : null;
}

/** Whether the last line's last move is on the board */
export function isAtEnd({ lines, line, step }: LinePlayback): boolean {
  return line === lines.length - 1 && step >= lines[line].moves.length;
}

/** The next position by itself; paused on the last one */
export function advance(playback: LinePlayback): LinePlayback {
  const next = forward(playback);
  return { ...next, playing: playback.playing && !isAtEnd(next) };
}

function forward(playback: LinePlayback): LinePlayback {
  const { lines, line, step } = playback;
  if (step < lines[line].moves.length) return { ...playback, step: step + 1 };
  return line + 1 < lines.length ? { ...playback, line: line + 1, step: 0 } : playback;
}

/** By hand: the next position, paused */
export const stepForward = (playback: LinePlayback): LinePlayback => ({ ...forward(playback), playing: false });

/** By hand: the position before, paused; null before the first line's start (back to the game) */
export function stepBack(playback: LinePlayback): LinePlayback | null {
  const { lines, line, step } = playback;
  if (step > 0) return { ...playback, step: step - 1, playing: false };
  return line > 0 ? { ...playback, line: line - 1, step: lines[line - 1].moves.length, playing: false } : null;
}

/** By hand: a position of the shown line, paused */
export const goToStep = (playback: LinePlayback, step: number): LinePlayback => ({
  ...playback,
  step: Math.max(0, Math.min(playback.lines[playback.line].moves.length, step)),
  playing: false,
});

/** The button: pauses, goes on, or starts over from the end */
export function togglePlaying(playback: LinePlayback): LinePlayback {
  if (isAtEnd(playback)) return { ...playback, line: 0, step: 0, playing: true };
  return { ...playback, playing: !playback.playing };
}

/** How long the board stays as it is before what follows */
export function playbackDelay({ lines, line, step }: LinePlayback): number {
  if (step >= lines[line].moves.length) return NEXT_LINE_MS;
  return step === 0 ? START_MS : STEP_MS;
}
