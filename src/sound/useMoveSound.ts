import { MutableRefObject, useEffect, useRef } from 'react';
import { BOARD_ANIMATION_MS } from '../components/boardConfig';
import type { MoveAction } from '../fx/types';
import type { GameOutcome } from '../outcome';
import { END_AFTER_MOVE_MS, endCue, MIN_MOVE_GAP_MS, ShownPosition, stepSound } from './cues';
import { listen, play, stopSounds } from './engine';

interface MoveSoundOptions extends ShownPosition {
  /** The screen is shown and its sound is on */
  active: boolean;
  /** What the move that led here does */
  actions: MoveAction[];
  /** How the game ended here: heard when a step forward reaches it */
  outcome?: GameOutcome;
  /** When the move's own effects and sounds are over (useMoveFx): the end of the game waits for them */
  settleMs?: number;
  /** The move's prelude (useMoveFx): the piece moves, and sounds, after it */
  leadMs?: number;
  /** Set by the board's drop handler: a dragged piece is already there, so it sounds at once */
  dropped?: MutableRefObject<boolean>;
}

/** The sounds of a board: its moves and the end of its game. Keeps no state, so it never re-renders */
export function useMoveSound({ game, ply, fen, active, actions, outcome, settleMs = 0, leadMs = 0, dropped }: MoveSoundOptions) {
  useEffect(() => {
    if (!active) return;
    const unlisten = listen();
    return () => {
      unlisten();
      stopSounds('end');
    };
  }, [active]);

  const previous = useRef<ShownPosition | null>(null);
  const lastAt = useRef(-Infinity);
  useEffect(() => {
    const next = { game, ply, fen };
    const sound = stepSound(previous.current, next, actions);
    previous.current = next;
    const wasDropped = dropped?.current ?? false;
    if (dropped) dropped.current = false;
    if (!sound || !active) return;
    const now = performance.now();
    const delayMs = wasDropped ? 0 : leadMs + BOARD_ANIMATION_MS;
    if (now - lastAt.current >= MIN_MOVE_GAP_MS) {
      lastAt.current = now;
      play(sound.cue, { delayMs, volume: sound.volume });
    }
    if (!sound.forward || !outcome) return;
    play(endCue(outcome), { delayMs: settleMs || delayMs + END_AFTER_MOVE_MS, group: 'end' });
    // Another move is shown before the end was heard
    return () => stopSounds('end');
    // Only a new position sounds; the rest belongs to it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, ply, fen]);
}
