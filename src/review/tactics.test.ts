import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { findTactic, materialSwing, mateTactic } from './tactics';

const fenAfter = (sans: string[]) => {
  const chess = new Chess();
  for (const san of sans) chess.move(san);
  return chess.fen();
};

describe('findTactic', () => {
  it('finds a piece left hanging, counted from before the move that left it', () => {
    // 1.e4 e5 2.Nf3 Qh4?? 3.Nxh4
    const tactic = findTactic(fenAfter(['e4', 'e5', 'Nf3']), ['d8h4', 'f3h4', 'g8f6'], 1, 3);
    expect(tactic).toEqual({ motif: { kind: 'hanging', piece: 'q', square: 'h4' }, line: ['Nxh4'], firstPly: 4 });
  });

  it('finds a fork', () => {
    const tactic = findTactic('3k4/2q5/8/8/3N4/8/8/6K1 w - - 0 1', ['d4e6', 'd8d7', 'e6c7', 'd7c7'], 0, 0);
    expect(tactic?.motif).toEqual({ kind: 'fork', attacker: 'n', targets: ['k', 'q'] });
    expect(tactic?.line).toEqual(['Ne6+', 'Kd7', 'Nxc7', 'Kxc7']);
  });

  it('finds a pin, the pinned piece falling', () => {
    const tactic = findTactic('4k3/7p/2n5/8/3P4/8/8/4KB2 w - - 0 1', ['f1b5', 'h7h6', 'd4d5', 'h6h5', 'd5c6'], 0, 0);
    expect(tactic?.motif).toEqual({ kind: 'pin', front: 'n', back: 'k' });
  });

  it('finds a skewer, the piece behind falling', () => {
    const tactic = findTactic('4r3/8/8/4k3/8/8/8/R5K1 w - - 0 1', ['a1e1', 'e5d6', 'e1e8'], 0, 0);
    expect(tactic?.motif).toEqual({ kind: 'skewer', front: 'k', back: 'r' });
  });

  it('finds a discovered attack and a discovered check', () => {
    const attack = findTactic('3k4/8/5q2/8/3N4/8/1B6/6K1 w - - 0 1', ['d4e6', 'd8d7', 'b2f6', 'd7e6'], 0, 0);
    expect(attack?.motif).toEqual({ kind: 'discovered', piece: 'b', target: 'q', check: false });
    const check = findTactic('7k/2q5/8/8/3N4/8/1B6/6K1 w - - 0 1', ['d4e6', 'h8g8', 'e6c7'], 0, 0);
    expect(check?.motif).toEqual({ kind: 'discovered', piece: 'b', target: 'k', check: true });
  });

  it('finds a promotion', () => {
    expect(findTactic('8/P7/8/8/8/8/8/k5K1 w - - 0 1', ['a7a8q'], 0, 0)?.motif).toEqual({ kind: 'promotion' });
  });

  it('finds nothing in a line that wins by no known motif, late, or not at all', () => {
    // 1.e4 e5 2.Nf3 Nc6 3.a3 Nf6 4.h3 Nxe4: the pawn falls after a quiet move that is no fork or pin
    expect(findTactic(fenAfter(['e4', 'e5', 'Nf3', 'Nc6']), ['a2a3', 'g8f6', 'h2h3', 'f6e4'], 1, 4)).toBeNull();
    // 1.e4 e5 2.Nf3 d6 3.Bc4 Bg4 4.Nc3 g6 5.Nxe5: the pawn on e5 is defended, the gain comes from 6.Qxg4
    expect(findTactic(fenAfter(['e4', 'e5', 'Nf3', 'd6', 'Bc4', 'Bg4', 'Nc3']), ['g7g6', 'f3e5', 'd6e5', 'd1g4'], 1, 7)).toBeNull();
    // An even trade wins nothing
    expect(findTactic(fenAfter(['e4', 'd5']), ['e4d5', 'd8d5'], 0, 2)).toBeNull();
    // A pawn won on the fifth ply of the line is too late
    expect(findTactic(fenAfter(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4']), ['f3d4', 'e5d4', 'e1g1', 'g8f6', 'c4f7'], 0, 6)).toBeNull();
  });
});

describe('mateTactic and materialSwing', () => {
  it('shows a mate from the mating side, and counts material along a line', () => {
    const fen = fenAfter(['e4', 'e5', 'Qh5', 'Nc6', 'Bc4']);
    expect(mateTactic(fen, ['g8f6', 'h5f7'], 1, 1, 5)).toEqual({ motif: { kind: 'mate', moves: 1 }, line: ['Qxf7#'], firstPly: 6 });
    expect(materialSwing(fenAfter(['e4', 'e5', 'Nf3']), ['d8h4', 'f3h4', 'g8f6'], 'w')).toBe(9);
  });
});
