import type { TranslationKey } from '../i18n';
import { EMOTIONS, type Emotion, type PokeKind } from '../mascot/spiritModel';
import type { GameReview } from './useGameReview';

/**
 * Shade, the review's mascot: an ink spirit who reacts to each reviewed move with an emotion (a frame)
 * and a short line of his own. He roots against the player (the side at the bottom of the board). Which
 * frame and line each move gets is chosen by the review server (`GameReview.reactions`, per side and
 * whether he lies as a puddle); this picks the one to show, and has his lines before a review and when
 * poked. The spirit drawn for each frame is in src/mascot/.
 */

/** His reaction is one of the spirit's emotions (src/mascot/spiritModel.ts) */
export type MascotFrame = Emotion;

export interface MascotReaction {
  frame: MascotFrame;
  /** His line; none for a move not classified yet */
  line?: TranslationKey;
}

/** A group of lines: `mascot.<who>.<name>.1…count` */
const group = (name: string, who: string, count: number): TranslationKey[] =>
  Array.from({ length: count }, (_, n) => `mascot.${who}.${name}.${n + 1}` as TranslationKey);

/** What he says when poked (the card cycles through them, `pokeLine`): angry, furious at a few pokes in
 *  a row, and only grumbling from his puddle at a single one while in despair (src/mascot/spiritModel.ts) */
export const POKE_LINES = group('angry', 'poke', 6);
export const POKE_RAGE_LINES = group('rage', 'poke', 4);
export const POKE_PUDDLE_LINES = group('puddle', 'poke', 6);

/** The line for the `n`th poke of the card (0-based) */
export function pokeLine(n: number, kind: PokeKind): TranslationKey {
  const lines = kind === 'rage' ? POKE_RAGE_LINES : kind === 'puddle' ? POKE_PUDDLE_LINES : POKE_LINES;
  return lines[n % lines.length];
}

export interface ShownReactionInput {
  review: Pick<GameReview, 'total' | 'isRunning' | 'reactions'>;
  /** The game's moves (SAN); none for a pasted position */
  moves: string[];
  /** Game moves played on the board (0 = the starting position) */
  currentMoveIndex: number;
  /** The side opposite the player (the board's top) */
  side: 'w' | 'b';
  /** He lies as a puddle (the last reaction shown was despair) */
  puddle?: boolean;
  /** Whether this build has the text of a line the server picked (`isTranslationKey`) */
  hasLine?: (key: string) => boolean;
}

/** His frame and line for the shown position */
export function shownReaction({ review, moves, currentMoveIndex, side, puddle, hasLine }: ShownReactionInput): MascotReaction {
  // A pasted position has no moves to review; a game not reviewed yet waits for its review
  if (moves.length === 0) return { frame: 'idle', line: 'mascot.position' };
  if (review.total === 0) return { frame: 'idle', line: 'mascot.idle' };
  if (currentMoveIndex === 0) return { frame: 'idle', line: review.isRunning ? 'mascot.reviewing' : 'mascot.start' };
  const reactions = review.reactions[currentMoveIndex - 1]?.[side];
  if (!reactions) return { frame: 'idle' };
  return knownReaction(puddle ? reactions.puddle : reactions.plain, hasLine);
}

/**
 * The server's reaction as this build can show it: the server is deployed on its own, so a frame this
 * build doesn't draw is idle, and a line it has no text for is left out (the move's comment still shows)
 */
export function knownReaction(reaction: MascotReaction, hasLine: (key: string) => boolean = () => true): MascotReaction {
  const frame = Object.prototype.hasOwnProperty.call(EMOTIONS, reaction.frame) ? reaction.frame : 'idle';
  return reaction.line && hasLine(reaction.line) ? { frame, line: reaction.line } : { frame };
}
