import { describe, it, expect } from 'vitest';
import { reviewAction } from './reviewAction';

const idle = { isRunning: false, total: 0, evaluated: 0, error: false };
const running = { isRunning: true, total: 10, evaluated: 4, error: false };
const done = { isRunning: false, total: 10, evaluated: 10, error: false };
const failed = { isRunning: false, total: 10, evaluated: 4, error: true };

describe('reviewAction', () => {
  it('offers to start a review not requested, disabled while the board asks', () => {
    expect(reviewAction(idle, false, false)).toEqual({ kind: 'start', disabled: false });
    expect(reviewAction(idle, false, true)).toEqual({ kind: 'start', disabled: true });
  });

  it('keeps the button while the review runs with its window open, then shows the progress', () => {
    expect(reviewAction(running, true, true)).toEqual({ kind: 'start', disabled: true });
    expect(reviewAction(running, true, false)).toEqual({ kind: 'progress' });
    // Requested, before the first position is in
    expect(reviewAction(idle, true, true)).toEqual({ kind: 'start', disabled: true });
    expect(reviewAction(idle, true, false)).toEqual({ kind: 'progress' });
  });

  it('shows the results once complete, disabled while they are on the board', () => {
    expect(reviewAction(done, true, false)).toEqual({ kind: 'results', disabled: false });
    expect(reviewAction(done, true, true)).toEqual({ kind: 'results', disabled: true });
  });

  it('offers to start again after a failed review', () => {
    expect(reviewAction(failed, true, false)).toEqual({ kind: 'start', disabled: false });
    expect(reviewAction(failed, true, true)).toEqual({ kind: 'start', disabled: true });
  });
});
