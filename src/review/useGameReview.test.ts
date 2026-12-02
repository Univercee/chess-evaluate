import { describe, expect, it } from 'vitest';
import { positionCommand } from './useGameReview';

describe('positionCommand', () => {
  it('sends the moves from the start, so the engine knows earlier positions (repetitions)', () => {
    expect(positionCommand(undefined, [])).toBe('position startpos');
    expect(positionCommand(undefined, ['e2e4', 'e7e5'])).toBe('position startpos moves e2e4 e7e5');
    const fen = '7k/8/8/8/8/8/8/K6Q w - - 0 1';
    expect(positionCommand(fen, ['h1h7'])).toBe(`position fen ${fen} moves h1h7`);
  });
});
