import type { PieceSymbol } from 'chess.js';
import type { MoveClass } from '../review/evaluation';
import type { FxEffect, FxPack, FxPrefs, FxRule, MoveFxContext } from './types';

/** Whether a rule applies to a move */
export function ruleMatches({ when }: FxRule, ctx: MoveFxContext): boolean {
  if (when.classes && !(ctx.moveClass && when.classes.includes(ctx.moveClass))) return false;
  if (when.pieces && !when.pieces.includes(ctx.piece)) return false;
  if (when.actions && !when.actions.some((action) => ctx.actions.includes(action))) return false;
  return true;
}

/** Ids of the effects a pack applies to a move: every matching rule's, in order, without repeats */
export function matchingEffectIds(pack: FxPack, ctx: MoveFxContext): string[] {
  const ids: string[] = [];
  for (const rule of pack.rules) {
    if (!ruleMatches(rule, ctx)) continue;
    for (const id of rule.effects) if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** Every effect id a pack can apply (for the settings list) */
export function packEffectIds(pack: FxPack): string[] {
  return [...new Set(pack.rules.flatMap((rule) => rule.effects))];
}

/** Whether an effect can be chosen for a move of that class by that piece */
export function choosableFor(effect: FxEffect | undefined, moveClass: MoveClass, piece: PieceSymbol): boolean {
  return !!effect?.choice && effect.choice.classes.includes(moveClass) && effect.choice.pieces.includes(piece);
}

/**
 * The visitor's choice for the move's class and piece, when there is one: the pack's choosable
 * effects make way for the chosen one (none for null; a choice that can't play there is ignored)
 */
function withChoice(ids: string[], ctx: MoveFxContext, prefs: FxPrefs, effects: Record<string, FxEffect>): string[] {
  if (!ctx.moveClass || !prefs.choices) return ids;
  const key = choiceKey(ctx.moveClass, ctx.piece);
  if (!(key in prefs.choices)) return ids;
  const chosen = prefs.choices[key];
  if (chosen !== null && !choosableFor(effects[chosen], ctx.moveClass, ctx.piece)) return ids;
  const rest = ids.filter((id) => !effects[id]?.choice);
  return chosen === null ? rest : [...rest, chosen];
}

/** The key of a pair "move class × piece" in the visitor's choices */
export const choiceKey = (moveClass: MoveClass, piece: PieceSymbol) => `${moveClass}:${piece}`;

/**
 * The effects to show for a move: the pack's matching effects (with the visitor's choice of the big
 * animation for the move's class and piece, if any), minus those the user turned off,
 * filtered by the level and the situation, then minus those replaced by another one still shown.
 * - Level "off": static marking (weight "base") and the move icon's animation.
 * - Reduced motion: static marking only.
 * - Level "important only": no minor animations.
 * - Light intensity (jumping or flipping through moves): no major animations.
 */
export function resolveEffects(pack: FxPack, ctx: MoveFxContext, prefs: FxPrefs, effects: Record<string, FxEffect>): FxEffect[] {
  const shown = withChoice(matchingEffectIds(pack, ctx), ctx, prefs, effects)
    .filter((id) => !prefs.disabled.includes(id))
    .map((id) => effects[id])
    .filter((effect): effect is FxEffect => !!effect)
    .filter((effect) => {
      if (effect.weight === 'base') return true;
      if (prefs.reducedMotion || (prefs.level === 'off' && !effect.icon)) return false;
      if (effect.weight === 'minor') return prefs.level === 'all';
      return ctx.intensity === 'full';
    });
  const replaced = new Set(shown.flatMap((effect) => effect.replaces ?? []));
  return shown.filter((effect) => !replaced.has(effect.id));
}
