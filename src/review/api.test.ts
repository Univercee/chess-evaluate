import { describe, expect, it } from 'vitest';
import { isRetryable, isReviewResponse, ReviewError } from './api';

const answer = (moves: number) => ({
  version: 1,
  classes: Array(moves).fill('good'),
  losses: Array(moves).fill(0),
  bestMoves: Array(moves).fill(null),
  comments: Array(moves).fill(null),
  bestInComment: Array(moves).fill(false),
  reactions: Array(moves).fill({ w: { plain: { frame: 'idle' }, puddle: { frame: 'idle' } }, b: { plain: { frame: 'idle' }, puddle: { frame: 'idle' } } }),
  sides: null,
});

describe('isReviewResponse', () => {
  it('takes an answer with a review of every move', () => {
    expect(isReviewResponse(answer(3), 3)).toBe(true);
  });

  it('refuses an answer of another shape or for another game', () => {
    expect(isReviewResponse(null, 3)).toBe(false);
    expect(isReviewResponse({ error: 'bad request' }, 3)).toBe(false);
    expect(isReviewResponse(answer(2), 3)).toBe(false);
    expect(isReviewResponse({ ...answer(3), reactions: undefined }, 3)).toBe(false);
    expect(isReviewResponse({ ...answer(3), version: '1' }, 3)).toBe(false);
  });
});

describe('isRetryable', () => {
  it('sends again after a network error or a server restarting or busy, never after a refusal', () => {
    expect(isRetryable(new TypeError('Failed to fetch'))).toBe(true);
    expect(isRetryable(new ReviewError('review 502', true))).toBe(true);
    expect(isRetryable(new ReviewError('review 400', false))).toBe(false);
    expect(isRetryable(new DOMException('aborted', 'AbortError'))).toBe(false);
  });
});
