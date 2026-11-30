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

/**
 * The effects to show for a move: the pack's matching effects, minus those the user turned off,
 * filtered by the level and the situation, then minus those replaced by another one still shown.
 * - Level "off": static marking (weight "base") and the move icon's animation.
 * - Reduced motion: static marking only.
 * - Level "important only": no minor animations.
 * - Light intensity (jumping or flipping through moves): no major animations.
 */
export function resolveEffects(pack: FxPack, ctx: MoveFxContext, prefs: FxPrefs, effects: Record<string, FxEffect>): FxEffect[] {
  const shown = matchingEffectIds(pack, ctx)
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
