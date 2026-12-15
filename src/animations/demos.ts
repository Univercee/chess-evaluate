import type { PieceSymbol } from 'chess.js';
import { EFFECT_META, PACKS } from '../fx/packs';
import { resolveEffects } from '../fx/resolve';
import type { MoveClass } from '../review/classify';

/**
 * The move effects the animations page shows, each with the class the classic pack plays it for
 * (src/fx/packs.ts). `without`: the pack's effects that card leaves out, so it shows its own as it is
 * (the home page's brilliant move is a knight's, for which the classic pack plays the impact in place
 * of the earthshake: that card leaves the impact out, so the earthshake shows). Plain data, so it is tested without a browser.
 */
export const DEMOS: { moveClass: MoveClass; effect: string; without?: string[] }[] = [
  { moveClass: 'brilliant', effect: 'quake', without: ['impact'] },
  { moveClass: 'brilliant', effect: 'impact' },
  { moveClass: 'only', effect: 'iaido' },
  { moveClass: 'blunder', effect: 'barrier' },
];

const ALL_PIECES: PieceSymbol[] = ['p', 'n', 'b', 'r', 'q', 'k'];

/**
 * The pieces whose moves of that class get the effect in a review (the classic pack, every animation
 * on, a move played forward): e.g. the earthshake for every piece but the knight, which has the impact
 */
export function effectPieces(moveClass: MoveClass, effect: string): PieceSymbol[] {
  return ALL_PIECES.filter((piece) =>
    resolveEffects(
      PACKS.classic,
      { from: 'e2', to: 'e4', piece, color: 'w', actions: [], moveClass, boardWidth: 400, flipped: false, runKey: '', intensity: 'full' },
      { level: 'all', pack: 'classic', disabled: [], reducedMotion: false },
      EFFECT_META
    ).some((shown) => shown.id === effect)
  );
}
