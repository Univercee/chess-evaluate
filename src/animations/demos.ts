import type { PieceSymbol } from 'chess.js';
import { availablePieces, effectiveChoice } from '../fx/choice';
import { PACKS } from '../fx/packs';
import type { FxChoices, FxPack } from '../fx/types';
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

/** The pieces whose moves of that class the effect can play for (Earthshake: every piece, the knight too) */
export function effectPieces(moveClass: MoveClass, effect: string): PieceSymbol[] {
  return availablePieces(effect, moveClass);
}

/** Per available piece, whether the effect plays for it now, or another animation (its id), or none */
export type PieceState = { piece: PieceSymbol; state: 'used' } | { piece: PieceSymbol; state: 'other'; other: string } | { piece: PieceSymbol; state: 'none' };

export function pieceStates(moveClass: MoveClass, effect: string, choices: FxChoices, pack: FxPack = PACKS.classic): PieceState[] {
  return effectPieces(moveClass, effect).map((piece) => {
    const current = effectiveChoice(pack, choices, moveClass, piece);
    if (current === effect) return { piece, state: 'used' };
    return current === null ? { piece, state: 'none' } : { piece, state: 'other', other: current };
  });
}
