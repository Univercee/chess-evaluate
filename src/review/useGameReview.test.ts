import { describe, expect, it } from 'vitest';
import { positionCommand, wholeLine } from './useGameReview';

describe('positionCommand', () => {
  it('sends the moves from the start, so the engine knows earlier positions (repetitions)', () => {
    expect(positionCommand(undefined, [])).toBe('position startpos');
    expect(positionCommand(undefined, ['e2e4', 'e7e5'])).toBe('position startpos moves e2e4 e7e5');
    const fen = '7k/8/8/8/8/8/8/K6Q w - - 0 1';
    expect(positionCommand(fen, ['h1h7'])).toBe(`position fen ${fen} moves h1h7`);
  });
});

describe('wholeLine', () => {
  it('makes a line cut short by the node limit whole from a longer one printed before', () => {
    const known = new Map<string, string[]>();
    const full = ['c5f2', 'e1d1', 'f6h6', 'f5h6'];
    expect(wholeLine(full, known)).toEqual(full);
    expect(wholeLine(['c5f2', 'e1d1'], known)).toEqual(full);
    // A new line from the same move replaces the old one
    expect(wholeLine(['c5f2', 'e1e2'], known)).toEqual(['c5f2', 'e1e2']);
    expect(wholeLine(['c5f2'], known)).toEqual(['c5f2', 'e1e2']);
  });
});

