import type { PieceSymbol } from 'chess.js';
import type { MoveClass } from '../review/evaluation';
import { EFFECT_META } from './packs';
import { choiceKey, choosableFor, resolveEffects } from './resolve';
import type { FxChoices, FxEffect, FxPack } from './types';

/**
 * The visitor's choice of a move's big animation, per pair "move class × piece" (the animations page).
 * Each pair has one animation or none; "for all available pieces" sets each piece's pair on its own, so
 * no set of pieces is stored. Only differences from the pack are kept: a pair chosen as the pack plays it
 * is dropped, so new animations and new defaults still reach the visitor. Pure, tested in Node.
 */

export const PIECES: PieceSymbol[] = ['p', 'n', 'b', 'r', 'q', 'k'];

/** The animation of a pair: an effect id, or null for none */
export type Choice = string | null;

/** One pair whose animation changed */
export interface ChoiceChange {
  piece: PieceSymbol;
  from: Choice;
  to: Choice;
}

/** Ids of the choosable effects, in the order of EFFECT_META, optionally only those for a class and/or piece */
export function choosableEffects(moveClass?: MoveClass | null, piece?: PieceSymbol | null, effects: Record<string, FxEffect> = EFFECT_META): string[] {
  return Object.values(effects)
    .filter((effect) => effect.choice)
    .filter((effect) => !moveClass || effect.choice!.classes.includes(moveClass))
    .filter((effect) => !piece || effect.choice!.pieces.includes(piece))
    .map((effect) => effect.id);
}

/** The classes that have a choosable animation, in a stable order */
export function choosableClasses(effects: Record<string, FxEffect> = EFFECT_META): MoveClass[] {
  const classes: MoveClass[] = [];
  for (const effect of Object.values(effects)) for (const cls of effect.choice?.classes ?? []) if (!classes.includes(cls)) classes.push(cls);
  return classes;
}

/** The animation the pack plays for a pair with no choice (every animation on, a move played forward) */
export function defaultChoice(pack: FxPack, moveClass: MoveClass, piece: PieceSymbol, effects: Record<string, FxEffect> = EFFECT_META): Choice {
  const shown = resolveEffects(
    pack,
    { from: 'e2', to: 'e4', piece, color: 'w', actions: [], moveClass, boardWidth: 400, flipped: false, runKey: '', intensity: 'full' },
    { level: 'all', pack: pack.id, disabled: [], reducedMotion: false },
    effects
  );
  return shown.find((effect) => effect.choice)?.id ?? null;
}

/** The animation that plays for a pair: the visitor's choice (if it can play there), else the pack's */
export function effectiveChoice(pack: FxPack, choices: FxChoices, moveClass: MoveClass, piece: PieceSymbol, effects: Record<string, FxEffect> = EFFECT_META): Choice {
  const key = choiceKey(moveClass, piece);
  if (key in choices) {
    const chosen = choices[key];
    if (chosen === null || choosableFor(effects[chosen], moveClass, piece)) return chosen;
  }
  return defaultChoice(pack, moveClass, piece, effects);
}

/**
 * Sets the animation (null: none) for each given piece's pair, one transaction per piece: the old one is
 * replaced, or it is set. Pieces it can't play for are skipped. Returns the new choices and what changed.
 */
export function setChoice(
  pack: FxPack,
  choices: FxChoices,
  effect: Choice,
  moveClass: MoveClass,
  pieces: PieceSymbol[],
  effects: Record<string, FxEffect> = EFFECT_META
): { choices: FxChoices; changes: ChoiceChange[] } {
  const next = { ...choices };
  const changes: ChoiceChange[] = [];
  for (const piece of pieces) {
    if (effect !== null && !choosableFor(effects[effect], moveClass, piece)) continue;
    const from = effectiveChoice(pack, next, moveClass, piece, effects);
    const key = choiceKey(moveClass, piece);
    if (effect === defaultChoice(pack, moveClass, piece, effects)) delete next[key];
    else next[key] = effect;
    if (from !== effect) changes.push({ piece, from, to: effect });
  }
  return { choices: next, changes };
}

/** The pieces an effect can play for in a class */
export function availablePieces(effect: string, moveClass: MoveClass, effects: Record<string, FxEffect> = EFFECT_META): PieceSymbol[] {
  return PIECES.filter((piece) => choosableFor(effects[effect], moveClass, piece));
}
