import { describe, expect, it } from 'vitest';
import { effectPieces, pieceStates } from '../animations/demos';
import { availablePieces, choosableClasses, choosableEffects, defaultChoice, effectiveChoice, setChoice } from './choice';
import { EFFECT_META, PACKS } from './packs';
import { resolveEffects } from './resolve';
import type { FxChoices, MoveFxContext } from './types';

const classic = PACKS.classic;

describe('what can be chosen', () => {
  it('the big animations, by class and piece', () => {
    expect(choosableEffects()).toEqual(['quake', 'iaido', 'barrier', 'impact', 'dead']);
    expect(choosableEffects('brilliant')).toEqual(['quake', 'impact', 'dead']);
    expect(choosableEffects('brilliant', 'b')).toEqual(['quake']);
    expect(choosableEffects('brilliant', 'r')).toEqual(['quake', 'dead']);
    expect(choosableEffects(null, 'n')).toEqual(['quake', 'iaido', 'barrier', 'impact']);
    expect(choosableEffects('mistake')).toEqual([]);
    expect(choosableClasses()).toEqual(['brilliant', 'only', 'blunder']);
  });

  it('the Earthshake can play for every piece, the knight too; Crimson Eye only for the knight', () => {
    expect(availablePieces('quake', 'brilliant')).toEqual(['p', 'n', 'b', 'r', 'q', 'k']);
    expect(effectPieces('brilliant', 'quake')).toEqual(['p', 'n', 'b', 'r', 'q', 'k']);
    expect(effectPieces('brilliant', 'impact')).toEqual(['n']);
    expect(effectPieces('brilliant', 'dead')).toEqual(['r']);
    expect(availablePieces('quake', 'only')).toEqual([]);
  });
});

describe('defaults', () => {
  it('as the pack plays them: a brilliant knight move has Crimson Eye, a rook Already Dead, other pieces the Earthshake', () => {
    expect(defaultChoice(classic, 'brilliant', 'n')).toBe('impact');
    expect(defaultChoice(classic, 'brilliant', 'r')).toBe('dead');
    expect(defaultChoice(classic, 'brilliant', 'b')).toBe('quake');
    expect(defaultChoice(classic, 'only', 'n')).toBe('iaido');
    expect(defaultChoice(classic, 'blunder', 'k')).toBe('barrier');
    expect(defaultChoice(PACKS.minimal, 'brilliant', 'n')).toBe(null);
    expect(effectiveChoice(classic, {}, 'brilliant', 'n')).toBe('impact');
  });

  it('the whole table: Iaido and Sealing barrier for every piece, Crimson Eye for the knight, Already Dead for the rook, Earthshake for the others', () => {
    for (const piece of ['p', 'n', 'b', 'r', 'q', 'k'] as const) {
      expect(defaultChoice(classic, 'only', piece)).toBe('iaido');
      expect(defaultChoice(classic, 'blunder', piece)).toBe('barrier');
      expect(defaultChoice(classic, 'brilliant', piece)).toBe(piece === 'n' ? 'impact' : piece === 'r' ? 'dead' : 'quake');
    }
  });
});

describe('choosing', () => {
  it('for one piece: replaces its animation, and the change says which one it was', () => {
    const { choices, changes } = setChoice(classic, {}, 'quake', 'brilliant', ['n']);
    expect(choices).toEqual({ 'brilliant:n': 'quake' });
    expect(changes).toEqual([{ piece: 'n', from: 'impact', to: 'quake' }]);
    expect(effectiveChoice(classic, choices, 'brilliant', 'n')).toBe('quake');
  });

  it('for all available pieces: each piece on its own, only the changed ones reported', () => {
    const all = ['p', 'n', 'b', 'r', 'q', 'k'] as const;
    const { choices, changes } = setChoice(classic, {}, 'quake', 'brilliant', [...all]);
    // Only the knight and the rook differ from the pack
    expect(choices).toEqual({ 'brilliant:n': 'quake', 'brilliant:r': 'quake' });
    expect(changes).toEqual([
      { piece: 'n', from: 'impact', to: 'quake' },
      { piece: 'r', from: 'dead', to: 'quake' },
    ]);
  });

  it('a choice equal to the pack is not stored; choosing it again changes nothing', () => {
    const { choices } = setChoice(classic, { 'brilliant:n': 'quake' }, 'impact', 'brilliant', ['n']);
    expect(choices).toEqual({});
    expect(setChoice(classic, {}, 'impact', 'brilliant', ['n']).changes).toEqual([]);
  });

  it('removing: no animation for those pieces; choosing again brings it back', () => {
    const removed = setChoice(classic, {}, null, 'blunder', ['p', 'k']);
    expect(removed.choices).toEqual({ 'blunder:p': null, 'blunder:k': null });
    expect(removed.changes).toEqual([
      { piece: 'p', from: 'barrier', to: null },
      { piece: 'k', from: 'barrier', to: null },
    ]);
    expect(setChoice(classic, removed.choices, 'barrier', 'blunder', ['p', 'k']).choices).toEqual({});
  });

  it('pieces the animation cannot play for are skipped', () => {
    expect(setChoice(classic, {}, 'impact', 'brilliant', ['b', 'n'])).toEqual({ choices: {}, changes: [] });
    expect(setChoice(classic, {}, 'impact', 'brilliant', ['b'])).toEqual({ choices: {}, changes: [] });
  });

  it("the cards' pieces: this animation, another one, or none", () => {
    const choices: FxChoices = { 'brilliant:p': null };
    expect(pieceStates('brilliant', 'quake', choices).map((entry) => entry.state)).toEqual(['none', 'other', 'used', 'other', 'used', 'used']);
    expect(pieceStates('brilliant', 'quake', choices)[3]).toEqual({ piece: 'r', state: 'other', other: 'dead' });
    expect(pieceStates('brilliant', 'quake', choices)[1]).toEqual({ piece: 'n', state: 'other', other: 'impact' });
    expect(pieceStates('brilliant', 'impact', { 'brilliant:n': 'quake' })).toEqual([{ piece: 'n', state: 'other', other: 'quake' }]);
  });
});

describe('the choice in a review', () => {
  const ctx = (overrides: Partial<MoveFxContext>): MoveFxContext => ({
    from: 'g1',
    to: 'f3',
    piece: 'n',
    color: 'w',
    actions: [],
    moveClass: 'brilliant',
    boardWidth: 400,
    flipped: false,
    runKey: '1',
    intensity: 'full',
    ...overrides,
  });
  const shown = (c: MoveFxContext, choices?: FxChoices) =>
    resolveEffects(classic, c, { level: 'all', pack: 'classic', disabled: [], choices, reducedMotion: false }, EFFECT_META).map((effect) => effect.id);

  it('without a choice, as the pack plays it', () => {
    expect(shown(ctx({}))).toEqual(['tint', 'badge-intro', 'impact']);
    expect(shown(ctx({}), {})).toEqual(['tint', 'badge-intro', 'impact']);
  });

  it('the chosen animation in place of the pack one, none for null', () => {
    expect(shown(ctx({}), { 'brilliant:n': 'quake' })).toEqual(['tint', 'badge-intro', 'quake']);
    expect(shown(ctx({}), { 'brilliant:n': null })).toEqual(['tint', 'badge-intro']);
    expect(shown(ctx({ moveClass: 'blunder', piece: 'q' }), { 'blunder:q': null })).toEqual(['tint', 'badge-intro']);
  });

  it('only for its own class and piece; a choice that cannot play there is ignored', () => {
    expect(shown(ctx({ piece: 'b' }), { 'brilliant:n': 'quake' })).toEqual(['tint', 'badge-intro', 'quake']);
    expect(shown(ctx({ moveClass: 'only' }), { 'brilliant:n': null })).toEqual(['tint', 'badge-intro', 'iaido']);
    expect(shown(ctx({ piece: 'b' }), { 'brilliant:b': 'impact' })).toEqual(['tint', 'badge-intro', 'quake']);
    expect(shown(ctx({}), { 'brilliant:n': 'unknown' })).toEqual(['tint', 'badge-intro', 'impact']);
  });

  it('a brilliant rook move: Already Dead in place of the Earthshake', () => {
    expect(shown(ctx({ piece: 'r', from: 'h3', to: 'h7' }))).toEqual(['tint', 'badge-intro', 'dead']);
    expect(shown(ctx({ piece: 'r' }), { 'brilliant:r': 'quake' })).toEqual(['tint', 'badge-intro', 'quake']);
    expect(shown(ctx({ piece: 'r', moveClass: 'only' }))).toEqual(['tint', 'badge-intro', 'iaido']);
  });

  it('the level and quick stepping still apply', () => {
    expect(shown(ctx({ intensity: 'light' }), { 'brilliant:n': 'quake' })).toEqual(['tint', 'badge']);
  });
});
