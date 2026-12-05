import { Chess, Move } from 'chess.js';
import type { MoveClass } from '../review/classify';
import showcase from './showcaseGame.json';

/**
 * The home page's game and its review, computed once by scripts/showcase-review.mjs (no engine on
 * the page): Legall's mate. The home page plays it back (ShowcaseGame), and the animations page
 * takes its brilliant move, only move and blunder as examples.
 */
export const GAME: { moves: Move[]; classes: MoveClass[] } = (() => {
  const chess = new Chess();
  chess.loadPgn(showcase.pgn);
  return { moves: chess.history({ verbose: true }), classes: showcase.classes as MoveClass[] };
})();

/** Every position of the game: FENS[i] is the position after i moves */
export const FENS = [new Chess().fen(), ...GAME.moves.map((move) => move.after)];

/** Index (0-based) of the game's first move of a class; -1 when it has none */
export function firstMoveOf(moveClass: MoveClass): number {
  return GAME.classes.indexOf(moveClass);
}
