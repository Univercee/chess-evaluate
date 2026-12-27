import { describe, it, expect } from 'vitest';
import { BODY_RADIUS, EMOTIONS, EMOTION_FAMILIES, STRONG_FADE_S, SpiritState, TRAIL_LIFE, calmed, stepSpring, type Spring } from './spiritModel';

const run = (s: SpiritState, seconds: number, reduced = false) => {
  for (let t = 0; t < seconds; t += 1 / 60) s.update(1 / 60, reduced);
};
// a fixed sequence, so glances and blinks are reproducible
const seeded = () => {
  let x = 0.3;
  return () => (x = (x * 9301 + 49297) % 233280 / 233280);
};

describe('spirit model', () => {
  it('a spring settles on its target', () => {
    const s: Spring = { x: 0, v: 0, k: 140, c: 15 };
    for (let i = 0; i < 180; i++) stepSpring(s, 1, 1 / 60);
    expect(s.x).toBeCloseTo(1, 3);
  });

  it('has six families of three strengths, each with a pose, plus the rest', () => {
    const all = Object.values(EMOTION_FAMILIES).flat();
    expect(Object.keys(EMOTION_FAMILIES)).toHaveLength(6);
    expect(new Set(all).size).toBe(18);
    expect(Object.keys(EMOTIONS).sort()).toEqual(['idle', ...all].sort());
  });

  it('moves smoothly to the asked emotion and stays there', () => {
    const s = new SpiritState(seeded());
    s.setEmotion('sadness');
    s.update(1 / 60, false);
    expect(s.params.sy.x).toBeGreaterThan(0.9); // not a jump
    run(s, 5);
    expect(s.emotion).toBe('sadness');
    expect(s.params.sy.x).toBeCloseTo(EMOTIONS.sadness.sy, 2);
  });

  it('a strong emotion fades to its middle one after a while', () => {
    expect(Object.values(EMOTION_FAMILIES).map(([weak, middle, strong]) => [calmed(weak), calmed(middle), calmed(strong)])).toEqual(
      Object.values(EMOTION_FAMILIES).map(([weak, middle]) => [weak, middle, middle]),
    );
    expect(calmed('idle')).toBe('idle');
    const s = new SpiritState(seeded());
    s.setEmotion('terror');
    run(s, STRONG_FADE_S - 0.2);
    expect(s.emotion).toBe('terror');
    run(s, 0.4);
    expect(s.emotion).toBe('fear');
    // asked again: strong again, for a while
    s.setEmotion('rage');
    run(s, 1);
    expect(s.emotion).toBe('rage');
    run(s, STRONG_FADE_S);
    expect(s.emotion).toBe('anger');
  });

  it('despair spreads him over the floor and lasts, until another emotion gathers him up', () => {
    const s = new SpiritState(seeded());
    s.setEmotion('despair');
    run(s, STRONG_FADE_S + 2);
    expect(s.emotion).toBe('despair');
    expect(s.spread).toBeCloseTo(1, 2);
    expect(s.fx.particles).toHaveLength(0);
    s.setEmotion('joy');
    run(s, 2);
    expect(s.spread).toBeCloseTo(0, 2);
  });

  it('with reduced motion holds the pose at once and leaves no trail', () => {
    const s = new SpiritState(seeded());
    run(s, 0.5);
    expect(s.trails[0].length).toBeGreaterThan(0);
    s.setEmotion('elation');
    s.update(0, true);
    expect(s.params.sx.x).toBe(EMOTIONS.elation.sx);
    expect(s.trails[0]).toHaveLength(0);
  });

  it("the eyes' trail particles live only so long", () => {
    const s = new SpiritState(seeded());
    run(s, 3);
    expect(Math.max(...s.trails[0].map((p) => p.age))).toBeLessThanOrEqual(TRAIL_LIFE);
  });

  it('a poke makes him angry for a while, then he goes back to the asked emotion', () => {
    const s = new SpiritState(seeded());
    s.setEmotion('mockery');
    s.poke();
    s.setEmotion('joy');
    run(s, 1);
    expect(s.emotion).toBe('anger');
    run(s, 1.5);
    expect(s.emotion).toBe('joy');
  });

  it('three pokes in a row make him furious', () => {
    const s = new SpiritState(seeded());
    s.setEmotion('mockery');
    s.poke();
    run(s, 0.5);
    s.poke();
    run(s, 0.5);
    expect(s.emotion).toBe('anger');
    s.poke();
    run(s, 0.1);
    expect(s.emotion).toBe('rage');
    run(s, 3.5);
    expect(s.emotion).toBe('mockery');
  });

  it('a poke during anger or rage only extends it', () => {
    const s = new SpiritState(seeded());
    s.setEmotion('mockery');
    expect(s.poke()).toBe('anger');
    run(s, 1);
    expect(s.poke()).toBe('anger');
    run(s, 1.5);
    expect(s.emotion).toBe('anger');
    run(s, 1.5);
    expect(s.emotion).toBe('mockery');
    for (let i = 0; i < 3; i++) { s.poke(); run(s, 0.2); }
    expect(s.emotion).toBe('rage');
    run(s, 2.5);
    expect(s.poke()).toBe('rage');
    run(s, 0.1);
    expect(s.emotion).toBe('rage');
  });

  it('lying as a puddle, a single poke only wobbles him, a few in a row still make him furious', () => {
    const s = new SpiritState(seeded());
    s.setEmotion('despair');
    run(s, 3);
    expect(s.poke()).toBe('puddle');
    run(s, 0.3);
    expect(s.emotion).toBe('despair');
    run(s, 1);
    s.poke();
    run(s, 0.3);
    expect(s.poke()).toBe('rage');
    run(s, 0.1);
    expect(s.emotion).toBe('rage');
  });

  it('lying as a puddle, a pointer close to him doesn\'t irritate him', () => {
    const s = new SpiritState(seeded());
    s.setEmotion('despair');
    run(s, 2);
    s.pointAt(s.body.x + BODY_RADIUS * 0.5, s.body.y);
    run(s, 1);
    expect(s.annoyance.x).toBeCloseTo(0, 2);
  });

  it('a pointer close to him irritates him; a far one only draws his gaze', () => {
    const s = new SpiritState(seeded());
    s.pointAt(0.9, 0.5);
    run(s, 1);
    expect(s.annoyance.x).toBeCloseTo(0, 2);
    expect(s.look.x.x).toBeGreaterThan(0.3);
    s.pointAt(s.body.x + BODY_RADIUS * 0.5, s.body.y);
    run(s, 1);
    expect(s.annoyance.x).toBeGreaterThan(0.9);
    expect(s.params.slant.x).toBeCloseTo(EMOTIONS.irritation.slant, 1);
    // he stays where he is and glares at it
    expect(Math.abs(s.body.x)).toBeLessThan(0.05);
    expect(s.look.x.x).toBeGreaterThan(0.3);
  });
});
