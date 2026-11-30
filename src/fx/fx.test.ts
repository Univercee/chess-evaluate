import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import type { MoveClass } from '../review/classify';
import { moveActions, moveFxContext } from './context';
import { FAST_STEP_MS, navigationIntensity } from './navigation';
import { EFFECT_META as EFFECTS, PACKS } from './packs';
import { matchingEffectIds, packEffectIds, resolveEffects, ruleMatches } from './resolve';
import { displayCell, movedPieceSquares, sliceLine, sliceSegment, tileParts } from './slice';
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

describe('the classic pack', () => {
  const classic = PACKS.classic;
  it.each([
    ['best', ['tint', 'badge']],
    ['blunder', ['tint', 'badge-intro', 'barrier']],
    ['brilliant', ['tint', 'badge-intro', 'quake']],
    ['only', ['tint', 'badge-intro', 'iaido']],
    ['mistake', ['tint', 'badge']],
  ] as const)('%s → %j', (moveClass, expected) => {
    expect(shown(classic, ctx({ moveClass }))).toEqual(expected);
  });

  it('the intro stands in for the corner badge, which comes back when the intro is off', () => {
    expect(shown(classic, ctx({ moveClass: 'only' }), prefs({ disabled: ['badge-intro'] }))).toEqual(['tint', 'badge', 'iaido']);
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

  it('"off" keeps the static marking and the intro of the icon, reduced motion only the marking', () => {
    expect(shown(PACKS.classic, brilliant, prefs({ level: 'off' }))).toEqual(['tint', 'badge-intro']);
    expect(shown(PACKS.classic, ctx({ moveClass: 'blunder' }), prefs({ level: 'off' }))).toEqual(['tint', 'badge-intro']);
    expect(shown(PACKS.classic, ctx({ moveClass: 'brilliant', intensity: 'light' }), prefs({ level: 'off' }))).toEqual(['tint', 'badge']);
    expect(shown(PACKS.classic, brilliant, prefs({ level: 'off', reducedMotion: true }))).toEqual(['tint', 'badge']);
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

describe('the iaido cut (slice.ts)', () => {
  const close = (p: { x: number; y: number }, x: number, y: number) => {
    expect(p.x).toBeCloseTo(x, 6);
    expect(p.y).toBeCloseTo(y, 6);
  };

  it('squares as displayed, also from Black', () => {
    expect(displayCell('a8', false)).toEqual({ col: 0, row: 0 });
    expect(displayCell('e4', false)).toEqual({ col: 4, row: 4 });
    expect(displayCell('a8', true)).toEqual({ col: 7, row: 7 });
    expect(displayCell('h1', true)).toEqual({ col: 0, row: 0 });
  });

  it('runs through both squares, across the whole board and past its edges, in the direction of the move', () => {
    // e2-e4: a vertical line through the e-file, drawn upwards
    const [a, b] = sliceSegment(sliceLine('e2', 'e4', false), 0.5);
    close(a, 4.5, 8.5);
    close(b, 4.5, -0.5);
    // A diagonal a1-h8 from Black: from the top-right corner down to the bottom-left
    const [c, d] = sliceSegment(sliceLine('a1', 'c3', true), 0);
    close(c, 8, 0);
    close(d, 0, 8);
  });

  it('a knight move cuts at its own angle', () => {
    const line = sliceLine('g1', 'f3', false);
    expect(line.along.x).toBeCloseTo(-1 / Math.sqrt(5), 6);
    expect(line.along.y).toBeCloseTo(-2 / Math.sqrt(5), 6);
  });

  it('whole tiles on each side; crossed tiles split into two pieces covering the tile', () => {
    // Along the 4th rank (a4-h4): the row of rank 4 is cut through its middle
    const line = sliceLine('a4', 'h4', false);
    expect(tileParts(line, 3, 0)).toEqual([{ side: -1 }]);
    expect(tileParts(line, 3, 7)).toEqual([{ side: 1 }]);
    const crossed = tileParts(line, 3, 4);
    expect(crossed).toHaveLength(2);
    const area = (poly: { x: number; y: number }[]) =>
      Math.abs(poly.reduce((sum, p, i) => sum + p.x * poly[(i + 1) % poly.length].y - poly[(i + 1) % poly.length].x * p.y, 0)) / 2;
    expect(area(crossed[0].polygon!) + area(crossed[1].polygon!)).toBeCloseTo(100 * 100, 3);
    expect(area(crossed[0].polygon!)).toBeCloseTo(5000, 3);
  });

  it('a line through a corner only grazes the tile next to it', () => {
    // The a1-h8 diagonal passes through the corners of b1/a2's neighbors: c1 lies wholly on one side
    const line = sliceLine('a1', 'h8', false);
    expect(tileParts(line, 2, 7)).toHaveLength(1);
    expect(tileParts(line, 1, 6)).toHaveLength(2);
  });

  it('the moved pieces are kept whole: the end square, and the rook too when castling', () => {
    expect(movedPieceSquares('d8', false)).toEqual(['d8']);
    expect(movedPieceSquares('c1', true)).toEqual(['c1', 'd1']);
    expect(movedPieceSquares('g8', true)).toEqual(['g8', 'f8']);
  });
});
