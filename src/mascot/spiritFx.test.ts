import { describe, expect, it } from 'vitest';
import { BURST_S, FX_CAP, burstMotion, eyeFlare, furEffect, isBurstKind, rageFire, type BurstKind } from './spiritFx';
import { STRONG_FADE_S, SpiritState } from './spiritModel';

function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const run = (state: SpiritState, seconds: number, reduced = false) => {
  for (let i = 0; i < seconds * 60; i++) state.update(1 / 60, reduced);
};

const KINDS: BurstKind[] = ['elation', 'terror', 'rage', 'shock', 'revulsion'];

describe('strong emotion bursts', () => {
  it('only the strong emotions have one', () => {
    expect(KINDS.every(isBurstKind)).toBe(true);
    expect(['idle', 'joy', 'anger', 'fear', 'surprise', 'disgust', 'sadness', 'despair'].some((e) => isBurstKind(e as never))).toBe(false);
  });

  // revulsion's blots are in the fur's shader: it throws nothing
  it.each(KINDS.filter((k) => k !== 'revulsion'))('%s throws particles, then stops and clears up', (kind) => {
    const s = new SpiritState(seeded());
    s.setEmotion(kind);
    expect(s.fx.kind).toBe(kind);
    let most = 0;
    for (let i = 0; i <= BURST_S * 60; i++) {
      s.update(1 / 60, false);
      most = Math.max(most, s.fx.particles.length);
    }
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(FX_CAP);
    expect(s.fx.kind).toBeNull();
    run(s, 2);
    expect(s.fx.particles).toHaveLength(0);
  });

  it('the same strong emotion for another move plays its burst again', () => {
    const s = new SpiritState(seeded());
    s.setEmotion('elation');
    run(s, 0.5);
    s.setEmotion('elation');
    expect(s.fx.t).toBeCloseTo(0.5, 1);
    s.setEmotion('elation', true);
    expect(s.fx.kind).toBe('elation');
    expect(s.fx.t).toBe(0);
    run(s, BURST_S + 0.5);
    expect(s.emotion).toBe('joy');
    s.setEmotion('elation', true);
    run(s, 0.1);
    expect(s.emotion).toBe('elation');
    expect(s.fx.kind).toBe('elation');
    // not a medium one: no jolt for each quiet move
    s.setEmotion('joy');
    run(s, 0.1);
    const v = s.params.sy.v;
    s.setEmotion('joy', true);
    expect(s.params.sy.v).toBe(v);
  });

  it('every envelope is back to rest when the burst ends', () => {
    for (const kind of KINDS) {
      const m = burstMotion(kind, BURST_S, 0);
      expect(m.dx).toBeCloseTo(0, 3);
      expect(m.dy).toBeCloseTo(0, 3);
      expect(m.sx).toBeCloseTo(1, 2);
      expect(m.sy).toBeCloseTo(1, 2);
      expect(m.shake).toBeCloseTo(0, 3);
      expect(m.still).toBeCloseTo(0, 3);
      expect(furEffect(kind, BURST_S)[1]).toBeCloseTo(0, 3);
      expect(eyeFlare(kind, BURST_S)).toBeCloseTo(0, 3);
    }
  });

  it('terror ices the fur over, shock runs a wave across it', () => {
    expect(furEffect('terror', 0.6)).toEqual([1, expect.closeTo(1, 2)]);
    expect(furEffect('shock', 0.5)[0]).toBe(2);
    expect(furEffect('revulsion', 0.6)).toEqual([4, expect.closeTo(1, 2)]);
    expect(furEffect('revulsion', 0)).toEqual([0, 0]);
  });

  it('fading to the middle emotion plays no burst', () => {
    const s = new SpiritState(seeded());
    s.setEmotion('rage');
    run(s, STRONG_FADE_S + 0.5);
    expect(s.emotion).toBe('anger');
    expect(s.fx.kind).toBeNull();
  });

  it('leaving the emotion early ends the emission', () => {
    const s = new SpiritState(seeded());
    s.setEmotion('rage');
    run(s, 0.3);
    s.setEmotion('joy');
    expect(s.fx.kind).toBeNull();
  });

  it('rage sets his fur on fire, then it goes back to ink', () => {
    expect(furEffect('rage', 0.5)).toEqual([3, expect.closeTo(1, 2)]);
    expect(rageFire(0)).toBe(0);
    expect(rageFire(BURST_S)).toBeCloseTo(0, 3);
  });

  it('three pokes in a row flame him up', () => {
    const s = new SpiritState(seeded());
    s.poke();
    s.poke();
    s.poke();
    expect(s.fx.kind).toBe('rage');
  });

  it('none with reduced motion', () => {
    const s = new SpiritState(seeded());
    s.setEmotion('terror');
    run(s, 0.5, true);
    expect(s.fx.kind).toBeNull();
    expect(s.fx.particles).toHaveLength(0);
  });
});
