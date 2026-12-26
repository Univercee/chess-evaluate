import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { acceptedSacrifice, findTactic, materialSwing, mateTactic, passTurn, playLine, wasThreatened } from './tactics';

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
    expect(tactic?.line).toEqual(['Ne6+', 'Kd7', 'Nxc7']);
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

describe('passTurn', () => {
  it('hands the move to the opponent, unless the side to move is in check', () => {
    expect(passTurn(fenAfter(['e4']))).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1');
    expect(passTurn(fenAfter(['e4', 'f5', 'Qh5+']))).toBeNull();
  });
});

describe('real game positions', () => {
  it('wins a rook left hanging, a promoted queen taken back counting as the pawn it was', () => {
    // 32.Kf3?? Qxf1+ 33.Rf2 Qxf2+ 34.Qxf2 gxf2 35.Ke2 f1=Q+ 36.Kxf1
    const fen = '2kr4/pp2p3/2p5/2P2p2/2q2P2/4Q1p1/P2RK3/5R2 w - - 0 32';
    const line = ['e2f3', 'c4f1', 'd2f2', 'f1f2', 'e3f2', 'g3f2', 'f3e2', 'f2f1q', 'e2f1', 'd8d2'];
    expect(findTactic(fen, line, 1, 62)).toEqual({ motif: { kind: 'hanging', piece: 'r', square: 'f1' }, line: ['Qxf1+'], firstPly: 63 });
  });

  it('wins a pawn in an exchange on its square, attacked twice and defended once', () => {
    // 13.h5?? Nxd4 14.Nxd4 Bxd4: the knight and the bishop against the knight on f3, as before 13.h5
    const fen = 'r1bq1rk1/5pp1/p1n1pb1p/1p1p4/3P3P/P1NB1N2/1PP1QPP1/R4RK1 w - - 0 13';
    const reply = ['c6d4', 'f3d4', 'f6d4', 'a3a4', 'b5b4'];
    const tactic = findTactic(fen, ['h4h5', ...reply], 1, 24);
    expect(tactic).toEqual({ motif: { kind: 'underdefended', piece: 'p', square: 'd4' }, line: ['Nxd4', 'Nxd4', 'Bxd4'], firstPly: 25 });
    expect(wasThreatened(fen, reply, tactic!, 25)).toBe(true);
  });

  it('takes taking back a piece that has just taken for an exchange', () => {
    // 22...Qh4 23.gxf7+ Rxf7: the pawn on f7 is taken back, nothing is won by it
    const game = '1. e4 c6 2. d4 d5 3. exd5 cxd5 4. Nc3 Nf6 5. Bd3 e6 6. Nf3 a6 7. Bg5 Be7 8. Qe2 Nc6 9. a3 b5 10. O-O O-O 11. h4 h6 12. Bxf6 Bxf6 13. h5 Nxd4 14. Nxd4 Bxd4 15. Rab1 Qd6 16. Nd1 Qe5 17. Qf3 Qf6 18. Qe2 Bb7 19. c3 Be5 20. Bc2 d4 21. Qd3 g6 22. hxg6 Qh4';
    const chess = new Chess();
    chess.loadPgn(game);
    const line = ['g6f7', 'f8f7', 'd3h3', 'h4h3', 'g2h3'];
    expect(playLine(chess.fen(), line)).toHaveLength(5);
    expect(findTactic(chess.fen(), line, 1, 44)).toBeNull();
    // A queen that grabs a defended pawn is lost: that is told
    expect(findTactic(fenAfter(['e4', 'e5', 'Nf3', 'd6']), ['f3e5', 'd6e5'], 1, 4)).toEqual({
      motif: { kind: 'hanging', piece: 'n', square: 'e5' },
      line: ['dxe5'],
      firstPly: 5,
    });
  });

  it('finds a fork behind a sacrifice the line declines', () => {
    // 10.Qxh6?? Bxf2+: 11.Kd1 in the line, as 11.Kxf2 Ng4+ forks the king and the queen
    const fen = 'r1b1k1r1/pppp1p1p/5q1p/2b1nN2/4P3/2P5/PP1Q1PPP/RN2KB1R w KQq - 0 10';
    const line = ['d2h6', 'c5f2', 'e1d1', 'f6h6', 'f5h6', 'g8g6'];
    expect(findTactic(fen, line, 1, 18)).toBeNull();
    expect(acceptedSacrifice(fen, line, 1, 18)).toEqual({
      motif: { kind: 'fork', attacker: 'n', targets: ['k', 'q'] },
      line: ['Bxf2+', 'Kxf2', 'Ng4+'],
      firstPly: 19,
      at: 2,
      sacrifice: 'b',
    });
    // Before 10.Qxh6 the queen stood on d2: taking on f2 runs into no fork
    expect(acceptedSacrifice(passTurn(fen)!, ['c5f2', 'e1d1'], 0, 18)).toBeNull();
  });
});

