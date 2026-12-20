import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import {
  bookMoves,
  buildBookTree,
  buildOpeningBook,
  continuations,
  detectOpening,
  openingCatalog,
  openingAt,
  openingFamily,
  openingsBySide,
  sanMoves,
  searchCatalog,
} from './book';
import { TABLES } from './bookData';

// The real lichess-org/chess-openings tables (Vite's ?raw imports work in Vitest too)
const book = buildOpeningBook(TABLES);
const tree = buildBookTree(TABLES);
const catalog = openingCatalog(TABLES);
const moves = (pgn: string) => sanMoves(pgn);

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

  it("names a position by the order it was played in, when the tables name it twice", () => {
    expect(detectOpening(book, '1. e4 e5 2. f4 exf4 3. Nc3')?.name).toBe("King's Gambit Accepted: Mason-Keres Gambit");
    // Every opening of the list keeps its own name on the board
    for (const { entries } of catalog) for (const entry of entries) expect(openingAt(book, entry.moves)?.name).toBe(entry.name);
  });

  it('finds nothing for a game that reaches no named line', () => {
    expect(detectOpening(book, '')).toBeUndefined();
  });
});

describe('openingsBySide', () => {
  const names = (pgn: string) => {
    const { w, b } = openingsBySide(book, moves(pgn));
    return [w?.name, b?.name];
  };

  it("names each side's opening by its own last move that has a name", () => {
    expect(names('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6')).toEqual(['Ruy Lopez', 'Ruy Lopez: Morphy Defense']);
    expect(names('1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be3 h5 7. a3 a5')).toEqual([
      'Sicilian Defense: Najdorf Variation, English Attack',
      'Sicilian Defense: Najdorf Variation',
    ]);
  });

  it('says how many moves of the game reach it', () => {
    const { w, b } = openingsBySide(book, moves('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Kf1 h6'));
    expect([w?.plies, b?.plies]).toEqual([5, 6]);
  });

  it('leaves out a side without one', () => {
    expect(names('1. e4')).toEqual(["King's Pawn Game", undefined]);
    expect(names('')).toEqual([undefined, undefined]);
  });
});

describe('bookMoves', () => {
  it('marks moves along a line, also between its named positions, until the game leaves it', () => {
    expect(bookMoves(tree, moves('1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Kd2 h6'))).toEqual([
      ...new Array(10).fill(true),
      false,
      false,
    ]);
  });

  it('comes back to theory by transposition', () => {
    // The Pirc by another order of moves
    expect(bookMoves(tree, moves('1. d4 d6 2. Nc3 Nf6 3. e4 g6'))[5]).toBe(true);
  });

  it('takes checks as a game writes them', () => {
    expect(bookMoves(tree, ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5', 'exd5', 'Na5', 'Bb5+'])).not.toContain(false);
  });

  it('is empty for no moves', () => expect(bookMoves(tree, [])).toEqual([]));
});

describe('continuations', () => {
  it('lists the book moves, the most branched first', () => {
    const first = continuations(tree, []);
    expect(first).toHaveLength(20);
    expect(first[0].san).toBe('e4');
    for (let i = 1; i < first.length; i++) expect(first[i - 1].lines).toBeGreaterThanOrEqual(first[i].lines);
  });

  it('is empty out of theory', () => expect(continuations(tree, moves('1. e4 e5 2. Ke2 Ke7 3. Kd3'))).toEqual([]));

  it('gives only legal moves, whatever the order of the moves before', () => {
    for (const pgn of ['1. d4 Nf6 2. c4 e6', '1. c4 e6 2. d4 Nf6', '1. e4 g6 2. d4 d6 3. Nc3 Nf6', '1. e4 c5 2. Nf3 Nc6 3. d4 cxd4 4. Nxd4']) {
      const chess = new Chess();
      chess.loadPgn(pgn);
      const legal = chess.moves().map((san) => san.replace(/[+#]$/, ''));
      const next = continuations(tree, chess.history());
      expect(next.length).toBeGreaterThan(0);
      for (const { san } of next) expect(legal).toContain(san);
    }
  });
});

describe('openingCatalog', () => {
  it('groups every name once, by family, with its shortest line', () => {
    expect(catalog[0].name).toBe('Sicilian Defense');
    expect(catalog[0].entries[0]).toMatchObject({ name: 'Sicilian Defense', eco: 'B20', moves: ['e4', 'c5'] });
    const names = catalog.flatMap((family) => family.entries.map((entry) => entry.name));
    expect(new Set(names).size).toBe(names.length);
    expect(names.length).toBeGreaterThan(3000);
  });

  it('searches by words, without accents, and by ECO code', () => {
    expect(searchCatalog(catalog, 'najdorf')[0]).toMatchObject({ name: 'Sicilian Defense: Najdorf Variation' });
    expect(searchCatalog(catalog, 'reti')[0].name).toMatch(/Réti/);
    expect(searchCatalog(catalog, 'kings gambit').length).toBeGreaterThan(50);
    const b90 = searchCatalog(catalog, 'B90');
    expect(b90.length).toBeGreaterThan(0);
    expect(b90.every((entry) => entry.eco === 'B90')).toBe(true);
    expect(searchCatalog(catalog, '  ')).toEqual([]);
  });
});
