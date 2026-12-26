import { Chess, type Move, type PieceSymbol } from 'chess.js';
import { availablePieces, effectiveChoice } from '../fx/choice';
import { PACKS } from '../fx/packs';
import type { FxChoices, FxPack } from '../fx/types';
import type { TranslationKey } from '../i18n';
import { FENS, GAME, firstMoveOf } from '../landing/showcase';
import type { MoveClass } from '../review/evaluation';

/**
 * The move effects the animations page shows, each with the class the classic pack plays it for
 * (src/fx/packs.ts). `without`: the pack's effects that card leaves out, so it shows its own as it is
 * (the home page's brilliant move is a knight's, for which the classic pack plays the impact in place
 * of the earthshake: that card leaves the impact out, so the earthshake shows). Plain data, so it is tested without a browser.
 */
export const DEMOS: { moveClass: MoveClass; effect: string; without?: string[]; example?: DemoExample }[] = [
  { moveClass: 'brilliant', effect: 'quake', without: ['impact'] },
  { moveClass: 'brilliant', effect: 'impact' },
  // The home page's game has no brilliant rook move: a position of its own, a rook given up on the back
  // rank to deflect the queen, mate next (1.Re8+ Qxe8 2.Qxe8#), its stroke down the board's middle
  { moveClass: 'brilliant', effect: 'dead', example: { fen: '6k1/2rq1ppp/8/1Q6/8/8/5PPP/4R1K1 w - - 0 1', san: 'Re8+', caption: 'animations.exampleComposed' } },
  { moveClass: 'only', effect: 'iaido' },
  { moveClass: 'blunder', effect: 'barrier' },
];

/** A card's own position, for an effect the home page's game has no move for */
export interface DemoExample {
  fen: string;
  san: string;
  caption: TranslationKey;
}

/** The move a card plays: the position before and after it, and how it is labelled ("5. Nxe5") */
export interface DemoMove {
  move: Move;
  before: string;
  after: string;
  label: string;
  caption: TranslationKey;
}

/** A card's move: its own example's, or the home page game's first move of the class */
export function demoMove(moveClass: MoveClass, example?: DemoExample): DemoMove {
  if (example) {
    const move = new Chess(example.fen).move(example.san);
    const [, , , , , fullMove] = example.fen.split(' ');
    return { move, before: move.before, after: move.after, label: `${fullMove}.${move.color === 'b' ? '..' : ''} ${move.san}`, caption: example.caption };
  }
  const index = firstMoveOf(moveClass);
  const move = GAME.moves[index];
  // The game may start from a set-up position: its moves count from there
  const fullMove = Number(FENS[index].split(' ')[5]);
  return { move, before: FENS[index], after: FENS[index + 1], label: `${fullMove}.${move.color === 'b' ? '..' : ''} ${move.san}`, caption: 'animations.example' };
}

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
