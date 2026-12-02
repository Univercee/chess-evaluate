import { describe, expect, it } from 'vitest';
import { motionReduced } from './motion';

describe('motionReduced', () => {
  it('follows the system setting unless the visitor chose to animate', () => {
    expect(motionReduced(false, null)).toBe(false);
    expect(motionReduced(false, 'reduce')).toBe(false);
    expect(motionReduced(true, null)).toBe(true);
    expect(motionReduced(true, 'reduce')).toBe(true);
    expect(motionReduced(true, 'animate')).toBe(false);
  });
});
