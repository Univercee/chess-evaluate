import { describe, it, expect } from 'vitest';
import { buildLine } from './gameLine';
import { capturedPieces, pieceGroups } from './capturedPieces';

describe('capturedPieces', () => {
  it("lists each side's captures, cheapest first", () => {
    // White takes a pawn and the queen; Black two pawns, then one en passant
    const line = buildLine(['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qxa2', 'Nxa2', 'b5', 'h3', 'b4', 'c4', 'bxc3']);
    expect(capturedPieces(line.moves)).toEqual({ w: ['p', 'q'], b: ['p', 'p', 'p'] });
    // Out of order: a knight taken before a pawn still comes after it
    expect(capturedPieces([{ color: 'w', captured: 'n' }, { color: 'w', captured: 'p' }, { color: 'w', captured: 'b' }])).toEqual({ w: ['p', 'n', 'b'], b: [] });
  });

  it('counts a promotion as nothing taken, a capture while promoting as the piece taken', () => {
    const line = buildLine(['b8=Q+', 'Kg7'], '7k/1P6/8/8/8/8/r7/4K3 w - - 0 1');
    expect(capturedPieces(line.moves)).toEqual({ w: [], b: [] });
    const taking = buildLine(['bxa8=Q'], 'r6k/1P6/8/8/8/8/8/4K3 w - - 0 1');
    expect(capturedPieces(taking.moves)).toEqual({ w: ['r'], b: [] });
  });

  it('is empty without moves', () => {
    expect(capturedPieces([])).toEqual({ w: [], b: [] });
  });
});

describe('pieceGroups', () => {
  it('groups runs of the same piece', () => {
    expect(pieceGroups(['p', 'p', 'p', 'n', 'b', 'b', 'q'])).toEqual([['p', 3], ['n', 1], ['b', 2], ['q', 1]]);
    expect(pieceGroups([])).toEqual([]);
  });
});
