import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import type { MoveClass } from '../review/classify';
import { moveActions, moveFxContext } from './context';
import { FAST_STEP_MS, navigationIntensity } from './navigation';
import { EFFECT_META as EFFECTS, PACKS } from './packs';
import { matchingEffectIds, packEffectIds, resolveEffects, ruleMatches } from './resolve';
import type { FxPack, FxPrefs, MoveFxContext } from './types';

const ctx = (overrides: Partial<MoveFxContext> = {}): MoveFxContext => ({
  from: 'e2',
  to: 'e4',
  piece: 'p',
  color: 'w',
  actions: [],
  moveClass: 'best',
  boardWidth: 400,
  flipped: false,
  runKey: '1-1',
  intensity: 'full',
  ...overrides,
});
const prefs = (overrides: Partial<FxPrefs> = {}): FxPrefs => ({ level: 'all', pack: 'classic', disabled: [], reducedMotion: false, ...overrides });
const shown = (pack: FxPack, c: MoveFxContext, p: FxPrefs = prefs()) => resolveEffects(pack, c, p, EFFECTS).map((e) => e.id);

describe('rules', () => {
  it('every given condition must hold; within one, any value matches', () => {
    const rule = { when: { classes: ['brilliant', 'only'] as MoveClass[], pieces: ['n' as const], actions: ['capture' as const, 'check' as const] }, effects: [] };
    expect(ruleMatches(rule, ctx({ moveClass: 'only', piece: 'n', actions: ['check'] }))).toBe(true);
    expect(ruleMatches(rule, ctx({ moveClass: 'only', piece: 'b', actions: ['check'] }))).toBe(false);
    expect(ruleMatches(rule, ctx({ moveClass: 'only', piece: 'n', actions: [] }))).toBe(false);
    expect(ruleMatches(rule, ctx({ moveClass: null, piece: 'n', actions: ['check'] }))).toBe(false);
    expect(ruleMatches({ when: {}, effects: [] }, ctx({ moveClass: null }))).toBe(true);
  });

  it('a pack applies every matching rule, without repeats', () => {
    const pack: FxPack = {
      id: 'test',
      label: 'fx.packClassic',
      description: 'fx.packClassicText',
      rules: [
        { when: {}, effects: ['tint', 'badge'] },
        { when: { pieces: ['n'] }, effects: ['quake', 'tint'] },
        { when: { actions: ['mate'] }, effects: ['barrier'] },
      ],
    };
    expect(matchingEffectIds(pack, ctx({ piece: 'n' }))).toEqual(['tint', 'badge', 'quake']);
    expect(matchingEffectIds(pack, ctx({ actions: ['mate'] }))).toEqual(['tint', 'badge', 'barrier']);
    expect(packEffectIds(pack)).toEqual(['tint', 'badge', 'quake', 'barrier']);
  });
});

describe('the classic pack keeps the earlier behavior', () => {
  const classic = PACKS.classic;
  it.each([
    ['best', ['tint', 'badge']],
    ['blunder', ['tint', 'badge-intro', 'barrier']],
    ['brilliant', ['tint', 'badge-intro', 'quake']],
    ['only', ['tint', 'badge-intro']],
    ['mistake', ['tint', 'badge']],
  ] as const)('%s → %j', (moveClass, expected) => {
    expect(shown(classic, ctx({ moveClass }))).toEqual(expected);
  });

  it('the intro stands in for the corner badge, which comes back when the intro is off', () => {
    expect(shown(classic, ctx({ moveClass: 'only' }), prefs({ disabled: ['badge-intro'] }))).toEqual(['tint', 'badge']);
  });

  it('the minimal pack never animates', () => {
    expect(shown(PACKS.minimal, ctx({ moveClass: 'brilliant' }))).toEqual(['tint', 'badge']);
  });
});

describe('settings and situations', () => {
  const brilliant = ctx({ moveClass: 'brilliant' });

  it('turned-off effects are left out', () => {
    expect(shown(PACKS.classic, brilliant, prefs({ disabled: ['quake'] }))).toEqual(['tint', 'badge-intro']);
  });

  it('flipping through moves (light) drops the big effects but keeps the marking', () => {
    expect(shown(PACKS.classic, ctx({ moveClass: 'brilliant', intensity: 'light' }))).toEqual(['tint', 'badge']);
  });

  it('"off" and reduced motion keep only the static marking', () => {
    expect(shown(PACKS.classic, brilliant, prefs({ level: 'off' }))).toEqual(['tint', 'badge']);
    expect(shown(PACKS.classic, brilliant, prefs({ reducedMotion: true }))).toEqual(['tint', 'badge']);
  });

  it('"important only" keeps the big effects and drops minor animations', () => {
    const pack: FxPack = { ...PACKS.classic, rules: [...PACKS.classic.rules, { when: {}, effects: ['minor-test'] }] };
    const effects = { ...EFFECTS, 'minor-test': { id: 'minor-test', label: 'fx.tint', description: 'fx.tintText', weight: 'minor' } as const };
    const ids = (p: FxPrefs) => resolveEffects(pack, brilliant, p, effects).map((e) => e.id);
    expect(ids(prefs())).toContain('minor-test');
    expect(ids(prefs({ level: 'major' }))).toEqual(['tint', 'badge-intro', 'quake']);
  });

  it('unknown effect ids in a pack are ignored', () => {
    const pack: FxPack = { ...PACKS.minimal, rules: [{ when: {}, effects: ['tint', 'nonexistent'] }] };
    expect(shown(pack, brilliant)).toEqual(['tint']);
  });
});

describe('navigationIntensity', () => {
  it('full only for a single step forward at a normal pace', () => {
    expect(navigationIntensity({ index: 4, at: 0 }, 5, 1000)).toBe('full');
    expect(navigationIntensity({ index: 4, at: 1000 }, 5, 1000 + FAST_STEP_MS - 1)).toBe('light');
    expect(navigationIntensity({ index: 5, at: 0 }, 4, 1000)).toBe('light');
    expect(navigationIntensity({ index: 0, at: 0 }, 20, 1000)).toBe('light');
    expect(navigationIntensity(null, 1, 1000)).toBe('light');
  });
});

describe('moveFxContext', () => {
  const lastMove = (moves: string[], fen?: string) => {
    const chess = new Chess(fen);
    let move;
    for (const san of moves) move = chess.move(san);
    return move!;
  };

  it('actions from the move: capture, en passant, castling, promotion, check, mate', () => {
    expect(moveActions(lastMove(['e4', 'd5', 'exd5']))).toEqual(['capture']);
    expect(moveActions(lastMove(['e4', 'a6', 'e5', 'd5', 'exd6']))).toEqual(['capture', 'enPassant']);
    expect(moveActions(lastMove(['O-O'], 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'))).toEqual(['castle']);
    expect(moveActions(lastMove(['b8=Q+'], '4k3/1P6/8/8/8/8/8/4K3 w - - 0 1'))).toEqual(['promotion', 'check']);
    expect(moveActions(lastMove(['f3', 'e5', 'g4', 'Qh4#']))).toEqual(['mate']);
  });

  it('carries the piece, color, class and board', () => {
    const c = moveFxContext(lastMove(['e4', 'e5', 'Nf3']), 'best', { boardWidth: 320, flipped: true, runKey: 'x', intensity: 'full' });
    expect(c).toMatchObject({ from: 'g1', to: 'f3', piece: 'n', color: 'w', moveClass: 'best', boardWidth: 320, flipped: true });
    expect(moveFxContext(lastMove(['e4']), undefined, { boardWidth: 1, flipped: false, runKey: 'y', intensity: 'light' }).moveClass).toBeNull();
  });
});
