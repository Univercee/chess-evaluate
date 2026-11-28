import { describe, expect, it } from 'vitest';
import { buildOpeningBook, detectOpening, openingFamily, sanMoves } from './book';
import { TABLES } from './bookData';

// The real lichess-org/chess-openings tables (Vite's ?raw imports work in Vitest too)
const book = buildOpeningBook(TABLES);

describe('sanMoves', () => {
  it('drops headers, comments, variations, NAGs, move numbers and the result', () => {
    const pgn = '[Event "x"]\n[Site "y"]\n\n1. e4 {best by test} e5 2.Nf3 (2. f4 exf4) Nc6 $1 3... a6 ; a remark\n4. Bb5+! 1-0';
    expect(sanMoves(pgn)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'a6', 'Bb5']);
  });

  it('stops at the limit', () => {
    expect(sanMoves('1. e4 e5 2. Nf3 Nc6', 3)).toEqual(['e4', 'e5', 'Nf3']);
  });
});

describe('openingFamily', () => {
  it('is the name before the colon', () => {
    expect(openingFamily('Sicilian Defense: Najdorf Variation')).toBe('Sicilian Defense');
    expect(openingFamily("King's Pawn Game")).toBe("King's Pawn Game");
  });
});

describe('detectOpening', () => {
  it('finds the deepest named line', () => {
    const najdorf = detectOpening(book, '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be3 e5 7. Nb3');
    expect(najdorf?.name).toMatch(/^Sicilian Defense: Najdorf Variation/);
    expect(najdorf?.family).toBe('Sicilian Defense');
    expect(najdorf?.eco).toMatch(/^B9/);
  });

  it('recognizes a transposition', () => {
    const pirc = detectOpening(book, '1. e4 d6 2. d4 Nf6 3. Nc3 g6');
    const transposed = detectOpening(book, '1. e4 g6 2. d4 d6 3. Nc3 Nf6');
    expect(pirc?.family).toBe('Pirc Defense');
    expect(transposed).toEqual(pirc);
  });

  it('finds nothing for a game that reaches no named line', () => {
    expect(detectOpening(book, '')).toBeUndefined();
  });
});
