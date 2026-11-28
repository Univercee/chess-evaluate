import { describe, expect, it } from 'vitest';
import { estimateRating, expectedAccuracy, gameRating, moveAccuracy, sideAccuracy, summarizeSides } from './accuracy';

describe('moveAccuracy', () => {
  it('is ~100 for a perfect move and falls with the loss, within 0–100', () => {
    expect(moveAccuracy(0)).toBeCloseTo(100, 3);
    expect(moveAccuracy(10)).toBeLessThan(moveAccuracy(5));
    expect(moveAccuracy(100)).toBe(0);
    // A negative loss (the move did better than expected) counts as none
    expect(moveAccuracy(-5)).toBe(moveAccuracy(0));
  });
});

describe('sideAccuracy', () => {
  it('needs at least 5 moves', () => {
    expect(sideAccuracy([0, 0, 0, 0])).toBeNull();
    expect(sideAccuracy([0, 0, 0, 0, 0])).toBeCloseTo(100, 3);
  });

  it('weighs a blunder more than the plain mean would', () => {
    const losses = [0, 0, 0, 0, 40];
    const mean = losses.map(moveAccuracy).reduce((a, b) => a + b) / losses.length;
    expect(sideAccuracy(losses)!).toBeLessThan(mean);
  });
});

describe('game rating', () => {
  it('follows the table from the accuracy alone', () => {
    expect(estimateRating(85)).toBe(1250);
    expect(estimateRating(90)).toBe(1550);
    expect(estimateRating(87.5)).toBe(1400);
  });

  it('expectedAccuracy is the inverse of the table', () => {
    for (const accuracy of [60, 80, 85, 90, 95]) expect(expectedAccuracy(estimateRating(accuracy))).toBeCloseTo(accuracy, 5);
  });

  it('with a known rating: 25 points per accuracy point, at most ±400, rounded to 50', () => {
    // A 1250 player is expected to play at 85%
    expect(gameRating(85, 1250)).toBe(1250);
    expect(gameRating(89, 1250)).toBe(1350);
    expect(gameRating(100, 1250)).toBe(1650);
    expect(gameRating(40, 1250)).toBe(850);
  });

  it('stays within 100–3200', () => {
    expect(estimateRating(0)).toBe(100);
    expect(estimateRating(150)).toBe(3200);
    // 100% itself is extrapolated past the last anchor (98% = 2500), not capped
    expect(estimateRating(100)).toBe(2850);
  });
});

describe('summarizeSides', () => {
  const white = [0, 0, 0, 0, 0];
  const black = [30, 30, 30, 30, 30];
  const interleaved = white.flatMap((w, i) => [w, black[i]]);

  it('splits the losses by side (White on even indexes)', () => {
    const { w, b } = summarizeSides(interleaved);
    expect(w.accuracy).toBeCloseTo(100, 3);
    expect(b.accuracy!).toBeLessThan(40);
    expect(w.rating).toBe(estimateRating(w.accuracy!));
  });

  it('a game starting with Black to move swaps the parity', () => {
    const { w, b } = summarizeSides(interleaved, 1);
    expect(b.accuracy).toBeCloseTo(100, 3);
    expect(w.accuracy!).toBeLessThan(40);
  });

  it('skips moves without an evaluation, and gives nothing below 5 moves', () => {
    const { w } = summarizeSides([0, 0, null, 0, 0, 0, 0, 0]);
    expect(w.accuracy).toBeNull();
    expect(w.rating).toBeNull();
  });

  it('anchors on the players’ ratings when given', () => {
    const { w } = summarizeSides(interleaved, 0, { w: 2000 });
    expect(w.rating).toBe(gameRating(w.accuracy!, 2000));
  });
});
