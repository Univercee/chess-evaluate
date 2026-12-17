import { describe, expect, it } from 'vitest';
import { MAX_WORKERS, reviewWorkerCount, TOUCH_MAX_WORKERS } from './workers';

const desktop = { cores: 16, touch: false };

describe('reviewWorkerCount', () => {
  it('leaves a core free, and stops at the most that still pays', () => {
    expect(reviewWorkerCount(100, { cores: 4, touch: false })).toBe(3);
    expect(reviewWorkerCount(100, desktop)).toBe(MAX_WORKERS);
    expect(reviewWorkerCount(100, { cores: 1, touch: false })).toBe(1);
  });

  it('phones and tablets run fewer', () => {
    expect(reviewWorkerCount(100, { cores: 6, touch: true })).toBe(TOUCH_MAX_WORKERS);
  });

  it('little reported memory means fewer workers', () => {
    expect(reviewWorkerCount(100, { ...desktop, memoryGb: 2 })).toBe(1);
    expect(reviewWorkerCount(100, { ...desktop, memoryGb: 4 })).toBe(2);
    expect(reviewWorkerCount(100, { ...desktop, memoryGb: 8 })).toBe(MAX_WORKERS);
  });

  it('a short game starts no more workers than it has positions for', () => {
    expect(reviewWorkerCount(3, desktop)).toBe(1);
    expect(reviewWorkerCount(9, desktop)).toBe(3);
  });

  it('without the core count, two', () => {
    expect(reviewWorkerCount(100, { touch: false })).toBe(2);
  });
});
