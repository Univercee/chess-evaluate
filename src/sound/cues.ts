import type { Color } from 'chess.js';
import type { MoveAction } from '../fx/types';
import type { GameOutcome } from '../outcome';
import type { MoveClass } from '../review/evaluation';

/**
 * Which sound goes with what: pure rules, without audio (engine.ts plays, synth.ts makes the sounds).
 * Listed in the order they are prepared: the everyday ones first.
 */
export const CUES = [
  'move',
  'capture',
  'castle',
  'start',
  'end',
  'win',
  'loss',
  'draw',
  'brilliant',
  'only',
  'blunder',
  'quake',
  'slash',
  'barrier',
  'impact',
  'dash',
  'stamp',
  'brush',
  'deadVoice',
  'nani',
] as const;
export type Cue = (typeof CUES)[number];

/** Moves shown closer together than this (a held arrow key, a drag along the graph) share a sound */
export const MIN_MOVE_GAP_MS = 60;
/** How loud a step back or a jump is, next to a move played forward */
const QUIET = 0.5;
/** The end of the game comes this long after its last move's effects and sounds, when it has any… */
export const END_GAP_MS = 120;
/** …and otherwise this long after the piece has landed */
export const END_AFTER_MOVE_MS = 180;

/** The sound of a move. Checks, mates and promotions have none of their own */
export function moveCue(actions: MoveAction[]): Cue {
  if (actions.includes('castle')) return 'castle';
  if (actions.includes('capture')) return 'capture';
  return 'move';
}

/** The sounds of special moves, by their review class: heard with or without animations */
const CLASS_CUES: Partial<Record<MoveClass, Cue>> = {
  brilliant: 'brilliant',
  only: 'only',
  blunder: 'blunder',
};

/** How long a class's sound is clearly heard (ms): the end of the game waits for it */
export const CLASS_CUE_MS: Partial<Record<Cue, number>> = { brilliant: 750, only: 650, blunder: 700 };

/** The sound of a move's class: only when the move is played forward at a normal pace */
export function classCue(moveClass: MoveClass | null, intensity: 'full' | 'light'): Cue | null {
  return (intensity === 'full' && moveClass && CLASS_CUES[moveClass]) || null;
}

/** The sound of a game's end: won or lost for a player, or just over when nobody here plays it */
export function endCue(outcome: GameOutcome, player?: Color): Cue {
  if (outcome.winner === null) return 'draw';
  if (!player) return 'end';
  return outcome.winner === player ? 'win' : 'loss';
}

/** A position on a board */
export interface ShownPosition {
  /** Changes for every game loaded or started; null: no game */
  game: string | null;
  ply: number;
  fen: string;
}

/**
 * What going from one shown position to another sounds like: a move forward by one is heard in full, a
 * step back or a jump is a quiet knock. Nothing when a game is opened, closed or started, or when the
 * position is the same (a review result, a flip, an engine update).
 */
export function stepSound(
  previous: ShownPosition | null,
  next: ShownPosition,
  actions: MoveAction[]
): { cue: Cue; volume: number; forward: boolean } | null {
  if (!previous || next.game === null || previous.game !== next.game) return null;
  if (previous.fen === next.fen && previous.ply === next.ply) return null;
  if (next.ply === previous.ply + 1) return { cue: moveCue(actions), volume: 1, forward: true };
  return { cue: 'move', volume: QUIET, forward: false };
}
