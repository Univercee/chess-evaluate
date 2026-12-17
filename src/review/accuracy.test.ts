import { describe, expect, it } from 'vitest';
import { estimateRating, gameRating, moveAccuracy, sideAccuracy, summarizeSides } from './accuracy';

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

  it('is the mean of the move accuracies, without the first two moves', () => {
    // The opening moves don't count, however they went
    expect(sideAccuracy([40, 40, 0, 0, 0])).toBeCloseTo(100, 3);
    const losses = [0, 0, 0, 10, 20];
    expect(sideAccuracy(losses)!).toBeCloseTo((moveAccuracy(0) + moveAccuracy(10) + moveAccuracy(20)) / 3, 10);
  });

  it('punishes errors hard: one mistake of 10 points in ten moves costs about 9 points', () => {
    expect(sideAccuracy([0, 0, 0, 0, 0, 0, 0, 0, 0, 10])!).toBeLessThan(94);
  });
});

describe('game rating', () => {
  it('rises with the accuracy, about 56 points per accuracy point', () => {
    expect(estimateRating(80)).toBe(1550);
    expect(estimateRating(90)).toBe(2100);
    expect(estimateRating(70)).toBe(950);
  });

  it("with the player's rating: three quarters of it plus the accuracy's part, rounded to 50", () => {
    expect(gameRating(80, 1500)).toBe(1650);
    // 100 rating points more move the estimate by 75
    expect(gameRating(80, 1600) - gameRating(80, 1500)).toBe(100);
    expect(gameRating(90, 1500)).toBeGreaterThan(gameRating(80, 1500));
    expect(gameRating(80)).toBe(estimateRating(80));
  });

  it('stays within 100–3200', () => {
    expect(estimateRating(0)).toBe(100);
    expect(estimateRating(150)).toBe(3200);
    expect(gameRating(30, 800)).toBe(100);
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
