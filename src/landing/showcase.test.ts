import { describe, expect, it } from 'vitest';
import { EFFECT_META, PACKS } from '../fx/packs';
import { DEMOS } from '../animations/demos';
import { FENS, GAME, firstMoveOf } from './showcase';

describe('the showcase game', () => {
  it('has a position for every move', () => {
    expect(FENS).toHaveLength(GAME.moves.length + 1);
    expect(GAME.classes).toHaveLength(GAME.moves.length);
  });

  // The home page and the animations page need these moves: rerunning scripts/showcase-review.mjs
  // must keep them
  it('has a brilliant move, an only move and a blunder', () => {
    for (const moveClass of ['brilliant', 'only', 'blunder'] as const) expect(firstMoveOf(moveClass)).toBeGreaterThanOrEqual(0);
    expect(GAME.moves[firstMoveOf('brilliant')].san).toBe('Nxe5');
    expect(GAME.moves[firstMoveOf('blunder')].san).toBe('Bxd1');
  });
});

describe('the animations page', () => {
  it('shows an effect the classic pack plays for that class', () => {
    for (const { moveClass, effect } of DEMOS) {
      expect(EFFECT_META[effect]).toBeDefined();
      expect(PACKS.classic.rules.some((rule) => rule.when.classes?.includes(moveClass) && rule.effects.includes(effect))).toBe(true);
    }
  });
});
