import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import type { MoveClass } from '../review/evaluation';
import { moveActions, moveFxContext } from './context';
import { FAST_STEP_MS, navigationIntensity } from './navigation';
import { EFFECT_META as EFFECTS, PACKS } from './packs';
import { matchingEffectIds, packEffectIds, resolveEffects, ruleMatches } from './resolve';
import { BOARD_ANIMATION_MS, IMPACT_LEAD_MS, IMPACT_PUSH_MS, IMPACT_WAVE_AT } from '../components/boardConfig';
import { DASH_SOUND_EARLY_MS, IMPACT_MAX_LEAD_MS, IMPACT_MS, impactLeadMs, impactMs, landingHop, landingMs, WAVE_MS, waveReachMs, wavePush } from './impact';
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

  it('a brilliant knight move has the impact, a prelude before the move, in place of the earthshake', () => {
    expect(shown(classic, ctx({ moveClass: 'brilliant', piece: 'n' }))).toEqual(['tint', 'badge-intro', 'impact']);
    expect(shown(classic, ctx({ moveClass: 'brilliant', piece: 'n' }), prefs({ disabled: ['impact'] }))).toEqual(['tint', 'badge-intro', 'quake']);
    expect(EFFECTS.impact.leadMs).toBeGreaterThan(0);
    expect(EFFECTS.impact.durationMs).toBeGreaterThan(EFFECTS.impact.leadMs!);
    expect(shown(classic, ctx({ moveClass: 'only', piece: 'n' }))).toEqual(['tint', 'badge-intro', 'iaido']);
    expect(shown(classic, ctx({ moveClass: 'brilliant', piece: 'n', intensity: 'light' }))).toEqual(['tint', 'badge']);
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

describe('the impact\'s pieces', () => {
  it('the shockwave reaches nearer pieces first, and never the knight', () => {
    expect(wavePush('f3', 'f3', false)).toBeNull();
    const near = wavePush('f3', 'g3', false)!;
    const far = wavePush('f3', 'a8', false)!;
    expect(near.delayMs).toBeLessThan(far.delayMs);
    expect(near.strength).toBeGreaterThan(far.strength);
    expect(far.delayMs).toBeLessThanOrEqual(WAVE_MS);
    // Away from the knight, as displayed: g3 is to its right, or to its left on a flipped board
    expect(near.x).toBeCloseTo(1);
    expect(wavePush('f3', 'g3', true)!.x).toBeCloseTo(-1);
    expect(wavePush('f3', 'f8', false)!.y).toBeCloseTo(-1);
  });

  it('the ring is timed by its easing', () => {
    expect(waveReachMs(0)).toBe(0);
    const times = [1, 2, 4, 6, 9].map((d) => waveReachMs(d)!);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(waveReachMs(100)).toBeNull();
  });

  it('pieces hop later and lower farther from the landing square', () => {
    const near = landingHop('e5', 'e6');
    const far = landingHop('e5', 'a1');
    expect(near.delayMs).toBeLessThan(far.delayMs);
    expect(near.strength).toBeGreaterThan(far.strength);
  });
});

describe('the impact\'s dash', () => {
  it('waits for the last push of the wave to end; the pieces hop as the knight lands', () => {
    for (const from of ['f3', 'a1', 'd4', 'h8']) {
      const lead = impactLeadMs(from, false);
      expect(lead).toBeGreaterThanOrEqual(IMPACT_LEAD_MS);
      expect(lead).toBeLessThanOrEqual(IMPACT_MAX_LEAD_MS);
      for (const square of ['a1', 'a8', 'h1', 'h8', 'e4', 'b7']) {
        const push = wavePush(from, square, false);
        if (push) expect(lead).toBeGreaterThanOrEqual(IMPACT_WAVE_AT + push.delayMs + IMPACT_PUSH_MS);
      }
      expect(landingMs(from, false)).toBe(lead + BOARD_ANIMATION_MS);
      expect(impactMs(from, false)).toBeLessThanOrEqual(IMPACT_MS);
    }
    // A knight in the middle dashes sooner than one in a corner
    expect(impactLeadMs('d4', false)).toBeLessThan(impactLeadMs('a1', false));
  });

  it('the effect takes the move\'s timings, the dash heard as the knight goes', () => {
    const timing = EFFECTS.impact.timing!(ctx({ from: 'f3', to: 'e5', piece: 'n', moveClass: 'brilliant' }));
    expect(timing.leadMs).toBe(impactLeadMs('f3', false));
    expect(timing.sounds?.find((s) => s.cue === 'dash')?.atMs).toBe(impactLeadMs('f3', false) - DASH_SOUND_EARLY_MS);
  });
});
