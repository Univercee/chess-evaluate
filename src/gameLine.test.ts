import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { buildLine, continueLine, isThreefold, linePosition, positionCommand } from './gameLine';

/** A long game of pseudo-random legal moves */
function randomGame(seed: number, plies: number) {
  let s = seed;
  const chess = new Chess();
  const played: string[] = [];
  while (played.length < plies && !chess.isCheckmate() && !chess.isStalemate()) {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
    const moves = chess.moves();
    played.push(chess.move(moves[(s >> 8) % moves.length]).san);
  }
  return played;
}

describe('buildLine', () => {
  it('has the positions and repetitions of a replayed game', () => {
    const shuffling = 'Nf3 Nf6 Ng1 Ng8 '.repeat(4).trim().split(' ');
    for (const sans of [randomGame(7, 80), randomGame(42, 80), shuffling]) {
      const line = buildLine(sans);
      const chess = new Chess();
      expect(line.fens[0]).toBe(chess.fen());
      sans.forEach((san, i) => {
        chess.move(san);
        expect(line.fens[i + 1]).toBe(chess.fen());
        expect(isThreefold(line, i + 1)).toBe(chess.isThreefoldRepetition());
      });
    }
  });

  it('finds a threefold repetition, and tells positions apart by en passant', () => {
    const line = buildLine('Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8'.split(' '));
    expect(isThreefold(line, 4)).toBe(false);
    expect(isThreefold(line, 8)).toBe(true);
    // After 2...d5 the e5 pawn may take en passant; the same placement later may not
    const enPassant = buildLine('e4 a6 e5 d5 Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8'.split(' '));
    expect(isThreefold(enPassant, 12)).toBe(false);
  });

  it('starts from a set-up position', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 b - - 0 30';
    const line = buildLine(['Kd7', 'e4'], fen);
    expect(line.fens[0]).toBe(fen);
    expect(line.moves[1].from).toBe('e2');
  });

  it('reuses the moves shared with a previous line, and only those', () => {
    const first = buildLine(['e4', 'e5', 'Nf3']);
    const second = buildLine(['e4', 'e5', 'Nc3'], undefined, first);
    expect(second.moves[1]).toBe(first.moves[1]);
    expect(second.fens).toEqual(buildLine(['e4', 'e5', 'Nc3']).fens);
    expect(buildLine(['e4'], undefined, first).fens).toEqual(first.fens.slice(0, 2));
    expect(buildLine([], undefined, first).fens).toHaveLength(1);
    const other = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
    expect(buildLine(['e4'], other, first).fens[0]).toBe(other);
  });
});

describe('continueLine', () => {
  it('plays a variation from inside the game', () => {
    const line = continueLine(buildLine(['e4', 'e5', 'Nf3']), 1, ['c5', 'Nf3']);
    expect(line.fens).toEqual(buildLine(['e4', 'c5', 'Nf3']).fens);
  });

  it('throws on an illegal move', () => {
    expect(() => continueLine(buildLine(['e4']), 1, ['e4'])).toThrow();
  });
});

describe('positionCommand', () => {
  it('sends the moves from the start, so the engine knows earlier positions (repetitions)', () => {
    expect(positionCommand(undefined, [])).toBe('position startpos');
    expect(positionCommand(undefined, ['e2e4', 'e7e5'])).toBe('position startpos moves e2e4 e7e5');
    const fen = '7k/8/8/8/8/8/8/K6Q w - - 0 1';
    expect(positionCommand(fen, ['h1h7'])).toBe(`position fen ${fen} moves h1h7`);
  });
});

describe('linePosition', () => {
  it('gives the start and the moves up to the ply, castling and promotion included', () => {
    const line = buildLine(['O-O', 'a1=Q', 'Kh2'], '4k3/8/8/8/8/8/p7/4K2R w K - 0 1');
    expect(linePosition(line, 0)).toBe('position fen 4k3/8/8/8/8/8/p7/4K2R w K - 0 1');
    expect(linePosition(line, 2)).toBe('position fen 4k3/8/8/8/8/8/p7/4K2R w K - 0 1 moves e1g1 a2a1q');
    expect(linePosition(continueLine(line, 1, ['Kd7']), 2)).toMatch(/moves e1g1 e8d7$/);
  });
});
