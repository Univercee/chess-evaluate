import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { demoMove, DEMOS } from '../animations/demos';
import { BADGE_INTRO_MOVE, BADGE_INTRO_MS, BOARD_ANIMATION_MS, IMPACT_PUSH_MS } from '../components/boardConfig';
import { IAIDO_TIMING, SLICE_MS } from '../components/QuakeBoard';
import {
  brushProfile,
  brushSvg,
  CUT_COLOR,
  cutSpray,
  cutSvg,
  DEAD_CHAR_TIMES,
  DEAD_COLUMNS,
  DEAD_MS,
  DEAD_SLICE_TIMING,
  DEAD_SPLIT_AT,
  DEAD_STRIKE_AT,
  DEAD_DIM_AT,
  DEAD_DIM_IN_MS,
  DEAD_SPOKEN,
  deadSounds,
  deadStrikeAt,
  DEAD_TEXT_AT,
  DEAD_VOICE_AT,
  DEAD_VOICE_MORAS,
  DEAD_VOICE_TEMPO,
  drySvg,
  DEAD_TEXT_OUT_AT,
  NANI_AT,
  NANI_PUNCH_MS,
  NANI_VOICE_AT,
  deadKeptSquares,
  kingSquareIn,
  seeded,
  seedOf,
  deadWavePush,
  deadWaveReachMs,
  WAVE_AT,
  WAVE_MS,
  waveSvg,
} from './dead';
import { moveFxContext } from './context';
import { EFFECT_META } from './packs';
import { boardParts, sliceLine } from './slice';

describe('Already Dead: timings', () => {
  it('the phrase starts as the badge moves to its corner, one character after another', () => {
    expect(DEAD_TEXT_AT).toBe(BOARD_ANIMATION_MS + Math.round(BADGE_INTRO_MS * BADGE_INTRO_MOVE));
    expect(DEAD_CHAR_TIMES).toHaveLength(DEAD_COLUMNS.join('').length);
    expect(DEAD_CHAR_TIMES[0]).toBe(DEAD_TEXT_AT);
    for (let i = 1; i < DEAD_CHAR_TIMES.length; i++) expect(DEAD_CHAR_TIMES[i]).toBeGreaterThan(DEAD_CHAR_TIMES[i - 1]);
    // A longer breath between the columns
    const [first] = DEAD_COLUMNS;
    expect(DEAD_CHAR_TIMES[first.length] - DEAD_CHAR_TIMES[first.length - 1]).toBeGreaterThan(DEAD_CHAR_TIMES[1] - DEAD_CHAR_TIMES[0]);
  });

  it('the cut alone: a short pause once the board is dark, its own sound only, no credit to give', () => {
    const strike = deadStrikeAt(false);
    expect(strike).toBeGreaterThan(DEAD_DIM_AT + DEAD_DIM_IN_MS);
    expect(strike - DEAD_TEXT_AT).toBeLessThan(600);
    expect(deadSounds(false)).toEqual([{ cue: 'brush', atMs: strike }]);
  });

  it('the version that plays sets the sounds, the text and the credit', () => {
    expect(DEAD_STRIKE_AT).toBe(deadStrikeAt(DEAD_SPOKEN));
    expect(EFFECT_META.dead.sounds).toEqual(deadSounds(DEAD_SPOKEN));
    expect(EFFECT_META.dead.credit).toBe(DEAD_SPOKEN ? 'VOICEVOX:青山龍星, VOICEVOX:雀松朱司' : undefined);
    expect(EFFECT_META.dead.description).toBe(DEAD_SPOKEN ? 'fx.deadSpokenText' : 'fx.deadText');
  });

  it('the halves part after the cut, and it all ends with the effect', () => {
    expect(deadStrikeAt(true)).toBeGreaterThan(DEAD_CHAR_TIMES[DEAD_CHAR_TIMES.length - 1]);
    expect(DEAD_SPLIT_AT).toBeGreaterThan(DEAD_STRIKE_AT);
    expect(DEAD_SLICE_TIMING.dimAt).toBeGreaterThan(BOARD_ANIMATION_MS);
    expect(DEAD_SLICE_TIMING.dimAt).toBeLessThan(DEAD_TEXT_AT);
    expect(DEAD_SLICE_TIMING.brightenAt).toBeGreaterThan(DEAD_SPLIT_AT);
    expect(DEAD_SLICE_TIMING.dimEnd).toBe(DEAD_MS);
    expect(EFFECT_META.dead.durationMs).toBe(DEAD_MS);
  });

  it("the iaido keeps its own timings", () => {
    expect(IAIDO_TIMING.splitAt + IAIDO_TIMING.splitMs).toBe(SLICE_MS);
  });

  it('the characters come with the voice: each at its mora', () => {
    expect(DEAD_VOICE_MORAS).toHaveLength(DEAD_CHAR_TIMES.length);
    // The voice sped up: its moras come sooner
    DEAD_CHAR_TIMES.forEach((at, i) => expect(at).toBe(DEAD_VOICE_AT + Math.round((DEAD_VOICE_MORAS[i] * 1000) / DEAD_VOICE_TEMPO)));
    expect(DEAD_VOICE_TEMPO).toBeGreaterThan(1);
  });

  it('the cry after the whole phrase, the phrase giving way to it; the stroke after the cry', () => {
    expect(NANI_AT).toBeGreaterThan(DEAD_CHAR_TIMES[DEAD_CHAR_TIMES.length - 1]);
    expect(DEAD_TEXT_OUT_AT).toBe(NANI_AT);
    expect(deadStrikeAt(true)).toBeGreaterThan(NANI_AT + NANI_PUNCH_MS);
    expect(deadSounds(true).find((s) => s.cue === 'nani')?.atMs).toBe(NANI_VOICE_AT);
  });

  it('the voice, a stamp per character, the brush at the stroke', () => {
    const sounds = deadSounds(true);
    expect(sounds.find((s) => s.cue === 'deadVoice')?.atMs).toBe(DEAD_VOICE_AT);
    expect(sounds.filter((s) => s.cue === 'stamp').map((s) => s.atMs)).toEqual(DEAD_CHAR_TIMES);
    expect(sounds.find((s) => s.cue === 'brush')?.atMs).toBe(deadStrikeAt(true));
  });
});

describe('Already Dead: the brush', () => {
  it('pressed at once, thin and dry at the end', () => {
    expect(brushProfile(-0.1)).toBe(0);
    expect(brushProfile(0)).toBeGreaterThan(0.4);
    expect(brushProfile(0.3)).toBe(1);
    expect(brushProfile(0.9)).toBeLessThan(0.5);
    expect(brushProfile(1)).toBe(0);
  });

  it("turned end for end: the full end at the cut's far end", () => {
    expect(brushSvg(300, 50, 18, 5)).toContain('<g transform="rotate(180 150.0 25.0)">');
  });

  it('the same move draws the same stroke, another move another one', () => {
    expect(brushSvg(400, 60, 20, seedOf('h3h7'))).toBe(brushSvg(400, 60, 20, seedOf('h3h7')));
    expect(brushSvg(400, 60, 20, seedOf('h3h7'))).not.toBe(brushSvg(400, 60, 20, seedOf('a1a8')));
    const random = seeded(1);
    for (let i = 0; i < 100; i++) expect(random()).toBeGreaterThanOrEqual(0);
  });

  it('a picture of the given size: red rim under black ink', () => {
    const svg = brushSvg(300, 50, 18, 5);
    expect(svg).toMatch(/^<svg [^>]*width="300.0" height="50.0"/);
    expect(svg.indexOf('#c8102e')).toBeLessThan(svg.indexOf('#060607'));
    expect(svg).not.toMatch(/NaN|Infinity/);
  });
});

describe('Already Dead: the dry brush', () => {
  const svg = drySvg(600, 90, 44, seedOf('e1e8'));

  it('a picture of the given size, turned end for end like the ragged one', () => {
    expect(svg).toMatch(/^<svg [^>]*width="600.0" height="90.0"/);
    expect(svg).toContain('<g transform="rotate(180 300.0 45.0)">');
    expect(svg).not.toMatch(/NaN|Infinity/);
  });

  it('black ink with dry gaps cut out of it, the cut a red line along its middle, inside the ink', () => {
    expect(svg).toContain('<mask id="m"');
    const inked = svg.indexOf('<g mask="url(#m)">');
    expect(inked).toBeGreaterThan(0);
    expect(svg.indexOf('color="#060607"', inked)).toBeGreaterThan(inked);
    const cut = svg.indexOf(`stroke="${CUT_COLOR}"`);
    expect(cut).toBeGreaterThan(inked);
    expect(svg.slice(inked, cut)).not.toContain('</g>');
    expect(svg).toContain('M0 45.0L600.0 45.0');
  });

  it('the same move draws the same stroke, another move another one', () => {
    expect(drySvg(600, 90, 44, seedOf('e1e8'))).toBe(svg);
    expect(drySvg(600, 90, 44, seedOf('a1a8'))).not.toBe(svg);
  });
});

describe("Already Dead on the animations page", () => {
  it('has its own position: a brilliant rook move', () => {
    const demo = DEMOS.find((d) => d.effect === 'dead')!;
    expect(demo.moveClass).toBe('brilliant');
    const { move, label } = demoMove(demo.moveClass, demo.example);
    expect(move.piece).toBe('r');
    expect(label).toBe('1. Re8+');
  });

  it("the others take the home page's game", () => {
    expect(demoMove('only').caption).toBe('animations.example');
    expect(demoMove('brilliant').move.piece).toBe('n');
  });
});

describe('the board cut in two (for overlays)', () => {
  it('two sides covering the board, on either side of the line', () => {
    const parts = boardParts(sliceLine('e1', 'e8', false));
    expect(parts.map((p) => p.side)).toEqual([1, -1]);
    // Down the e-file's middle: 56.25% of the board from its left
    for (const part of parts) for (const p of part.polygon!) expect([0, 56.25, 100]).toContain(Math.round(p.x * 100) / 100);
  });
});

describe('Already Dead keeps the moved pieces, and the king that cries out, whole, still and lit', () => {
  it("finds a side's king in a position", () => {
    expect(kingSquareIn('6k1/2rq1ppp/8/1Q6/8/8/5PPP/4R1K1 w - - 0 1', 'b')).toBe('g8');
    expect(kingSquareIn('6k1/2rq1ppp/8/1Q6/8/8/5PPP/4R1K1 w - - 0 1', 'w')).toBe('g1');
    expect(kingSquareIn(undefined, 'w')).toBeNull();
  });

  it('the moved pieces and the king of the side that did not move', () => {
    const after = '4R1k1/2rq1ppp/8/1Q6/8/8/5PPP/6K1 b - - 1 1';
    expect(deadKeptSquares(['e8'], after, 'w', true)).toEqual({ keep: ['e8', 'g8'], king: 'g8' });
    expect(deadKeptSquares(['e8'], undefined, 'w', true)).toEqual({ keep: ['e8'], king: null });
    // The cut alone: the king is like any other piece
    expect(deadKeptSquares(['e8'], after, 'w', false)).toEqual({ keep: ['e8'], king: null });
  });

  it('the effect context carries the position after the move', () => {
    const move = new Chess('6k1/2rq1ppp/8/1Q6/8/8/5PPP/4R1K1 w - - 0 1').move('Re8+');
    expect(moveFxContext(move, 'brilliant', { boardWidth: 400, flipped: false, runKey: '', intensity: 'full' }).after).toBe(move.after);
  });
});

describe('Already Dead: the cut', () => {
  it('a lens of the given size: black edges around red, a bright core', () => {
    const svg = cutSvg(600, 60, 16, seedOf('e1e8'));
    expect(svg).toMatch(/^<svg [^>]*width="600.0" height="60.0"/);
    expect(svg).not.toMatch(/NaN|Infinity/);
    const black = svg.indexOf('fill="#060607"');
    expect(black).toBeGreaterThan(0);
    expect(svg.indexOf(`fill="${CUT_COLOR}"/>`)).toBeGreaterThan(black);
    expect(svg).toBe(cutSvg(600, 60, 16, seedOf('e1e8')));
  });

  it('drops thrown off both sides, inside the board, the same for the same move', () => {
    const spray = cutSpray(seedOf('e8e1'));
    expect(spray).toHaveLength(36);
    expect(new Set(spray.map((drop) => drop.side))).toEqual(new Set([1, -1]));
    for (const drop of spray) {
      expect(drop.t).toBeGreaterThanOrEqual(0.1);
      expect(drop.t).toBeLessThanOrEqual(0.9);
      expect(drop.distance).toBeGreaterThan(0);
      expect(Math.abs(drop.angle)).toBeLessThan(Math.PI / 2);
    }
    expect(cutSpray(seedOf('e8e1'))).toEqual(spray);
  });

  it('the wave reaches the near pieces first, the middle of the cut sooner than its ends, and not the far ones', () => {
    expect(deadWaveReachMs(1, 0.5)!).toBeLessThan(deadWaveReachMs(2, 0.5)!);
    expect(deadWaveReachMs(2, 0.5)!).toBeLessThan(deadWaveReachMs(2, 0.1)!);
    expect(deadWaveReachMs(3.3, 0.5)!).toBeLessThanOrEqual(WAVE_MS);
    expect(deadWaveReachMs(4, 0.5)).toBeNull();
  });

  it('the wave pushes pieces straight away from the cut, weaker farther off, both ways up', () => {
    const near = deadWavePush('e1', 'e8', 'f4', false)!;
    const far = deadWavePush('e1', 'e8', 'g4', false)!;
    expect([near.x, near.y].map(Math.round)).toEqual([1, 0]);
    expect(Math.round(deadWavePush('e1', 'e8', 'd4', false)!.x)).toBe(-1);
    expect(Math.round(deadWavePush('e1', 'e8', 'f4', true)!.x)).toBe(-1);
    expect(Math.round(deadWavePush('a4', 'h4', 'c5', false)!.y)).toBe(-1);
    expect(near.atMs).toBeGreaterThan(WAVE_AT);
    expect(far.atMs).toBeGreaterThan(near.atMs);
    expect(far.strength).toBeLessThan(near.strength);
    // On the cut, and beyond the wave
    expect(deadWavePush('e1', 'e8', 'e4', false)).toBeNull();
    expect(deadWavePush('e1', 'e8', 'a4', false)).toBeNull();
    // Still again before the effect ends
    for (const file of 'bcdfgh') for (const rank of '12345678') {
      const push = deadWavePush('e1', 'e8', file + rank, false);
      if (push) expect(push.atMs + IMPACT_PUSH_MS).toBeLessThanOrEqual(DEAD_MS);
    }
  });

  it('a pressure wave: a bright front of the given size, bowed from the cut', () => {
    const svg = waveSvg(600, 60);
    expect(svg).toMatch(/^<svg [^>]*width="600.0" height="60.0"/);
    expect(svg).toContain('M0 0Q300.0 120.0 600.0 0');
    expect(svg).not.toMatch(/NaN|Infinity/);
  });
});
