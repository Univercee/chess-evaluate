import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import type { StockfishScore } from '../hooks/useStockfish';
import { MoveContext, PositionEval, terminalEval } from './classify';
import { moveFacts } from './moveFacts';

const cp = (value: number): StockfishScore => ({ type: 'cp', value });
const evalOf = (...lines: [string[], StockfishScore][]): PositionEval => ({
  lines: lines.map(([pv, score]) => ({ score, pv })),
});
const fenAfter = (sans: string[]) => {
  const chess = new Chess();
  for (const san of sans) chess.move(san);
  return chess.fen();
};

describe('moveFacts', () => {
  it('marks a checkmate', () => {
    const before = fenAfter(['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6']);
    const chess = new Chess(before);
    chess.move('Qxf7#');
    const ctx: MoveContext = { fenBefore: before, playedUci: 'h5f7', before: evalOf([['h5f7'], cp(0)]), after: terminalEval(chess.fen())! };
    expect(moveFacts(ctx, 'best')).toEqual({ checkmate: true });
  });

  it('marks a blunder that gives the queen away, not a queen trade', () => {
    // 1.e4 e5 2.Nf3 Qh4?? 3.Nxh4
    const hangs: MoveContext = {
      fenBefore: fenAfter(['e4', 'e5', 'Nf3']),
      playedUci: 'd8h4',
      before: evalOf([['b8c6'], cp(-30)]),
      after: evalOf([['f3h4', 'g8f6'], cp(900)]),
    };
    expect(moveFacts(hangs, 'blunder', 3)).toMatchObject({ givesQueen: true, allows: { motif: { kind: 'hanging', piece: 'q' } } });
    expect(moveFacts(hangs, 'mistake', 3)?.givesQueen).toBeUndefined();
    // The queen walked into the knight's reach: the move made the tactic, no threat was ignored
    expect(moveFacts(hangs, 'blunder', 3)?.threat).toBeUndefined();
    // 1.d4 e5 2.dxe5 d6 3.exd6 Qxd6 4.Qxd6 Bxd6: the queens come off, nothing is given away
    const trade: MoveContext = {
      fenBefore: fenAfter(['d4', 'e5', 'dxe5', 'd6', 'exd6']),
      playedUci: 'd8d6',
      before: evalOf([['f8d6'], cp(-100)]),
      after: evalOf([['d1d6', 'f8d6'], cp(100)]),
    };
    expect(moveFacts(trade, 'blunder')?.givesQueen).toBeUndefined();
  });

  it('names what the best move missed, and what the reply wins, unless the best move loses it too', () => {
    // 1.e4 e5 2.Nf3 Qh4 3.a3?: the queen could be taken, and 3...Qxe4+ takes a pawn
    const ctx: MoveContext = {
      fenBefore: fenAfter(['e4', 'e5', 'Nf3', 'Qh4']),
      playedUci: 'a2a3',
      before: evalOf([['f3h4'], cp(900)]),
      after: evalOf([['h4e4'], cp(-50)]),
    };
    const facts = moveFacts(ctx, 'miss', 4);
    expect(facts?.missed).toEqual({ motif: { kind: 'hanging', piece: 'q', square: 'h4' }, line: ['Nxh4'], firstPly: 4 });
    expect(facts?.allows?.motif).toEqual({ kind: 'hanging', piece: 'p', square: 'e4' });
    // 1.e4 d5 2.a3 dxe4: the best line (as the engine sees it here) loses the pawn as well
    const both: MoveContext = {
      fenBefore: fenAfter(['e4', 'd5']),
      playedUci: 'a2a3',
      before: evalOf([['h2h3', 'd5e4'], cp(0)]),
      after: evalOf([['d5e4'], cp(30)]),
    };
    expect(moveFacts(both, 'inaccuracy', 2)).toBeNull();
  });

  it("gives a good move its own tactic, not a capture it makes itself", () => {
    const fork: MoveContext = {
      fenBefore: '3k4/2q5/8/8/3N4/8/8/6K1 w - - 0 1',
      playedUci: 'd4e6',
      before: evalOf([['d4e6', 'd8d7', 'e6c7', 'd7c7'], cp(600)]),
      after: evalOf([['d8d7', 'e6c7', 'd7c7'], cp(-600)]),
    };
    expect(moveFacts(fork, 'best')?.gets?.motif).toEqual({ kind: 'fork', attacker: 'n', targets: ['k', 'q'] });
    const takes: MoveContext = {
      fenBefore: fenAfter(['e4', 'e5', 'Nf3', 'Qh4']),
      playedUci: 'f3h4',
      before: evalOf([['f3h4', 'g8f6'], cp(900)]),
      after: evalOf([['g8f6'], cp(-900)]),
    };
    expect(moveFacts(takes, 'best')).toBeNull();
  });

  it('tells an ignored threat from a tactic the move makes', () => {
    // 1.e4 e5 2.d4 exd4 3.Qxd4 Nc6 4.a3??: the knight attacked the queen already, 4...Nxd4
    const queen: MoveContext = {
      fenBefore: fenAfter(['e4', 'e5', 'd4', 'exd4', 'Qxd4', 'Nc6']),
      playedUci: 'a2a3',
      before: evalOf([['d4e3'], cp(0)]),
      after: evalOf([['c6d4'], cp(-900)]),
    };
    expect(moveFacts(queen, 'blunder', 6)).toMatchObject({ allows: { motif: { kind: 'hanging', piece: 'q', square: 'd4' } }, threat: true });
    // 1.e4 e5 2.Qh5 Nc6 3.Bc4 Nf6??: Qxf7# was threatened
    const mate: MoveContext = {
      fenBefore: fenAfter(['e4', 'e5', 'Qh5', 'Nc6', 'Bc4']),
      playedUci: 'g8f6',
      before: evalOf([['g7g6'], cp(-50)]),
      after: evalOf([['h5f7'], { type: 'mate', value: 1 }]),
    };
    expect(moveFacts(mate, 'blunder', 5)).toMatchObject({ allows: { motif: { kind: 'mate', moves: 1 } }, threat: true });
  });

  it('names the piece that falls when the best move loses another one instead', () => {
    // 13.h5?? Nxd4 14.Nxd4 Bxd4; the best, 13.Qe3, gives the pawn on h4 (13...Bxh4 14.Nxh4 Qxh4), not d4
    const ctx: MoveContext = {
      fenBefore: 'r1bq1rk1/5pp1/p1n1pb1p/1p1p4/3P3P/P1NB1N2/1PP1QPP1/R4RK1 w - - 0 13',
      playedUci: 'h4h5',
      before: evalOf([['e2e3', 'f6h4', 'f3h4', 'd8h4', 'f2f4'], cp(-67)]),
      after: evalOf([['c6d4', 'f3d4', 'f6d4', 'a3a4', 'b5b4'], cp(339)]),
    };
    expect(moveFacts(ctx, 'blunder', 24)).toEqual({
      allows: { motif: { kind: 'underdefended', piece: 'p', square: 'd4' }, line: ['Nxd4', 'Nxd4', 'Bxd4'], firstPly: 25 },
      threat: true,
    });
  });

  it('names a piece won by force after a quiet move, both allowed and missed', () => {
    const game = new Chess();
    game.loadPgn('1. d4 Nf6 2. h3 d5 3. Bf4 e6 4. Nf3 Bd6 5. Ne5 Nbd7 6. e3 c5 7. Be2 O-O 8. O-O Qb6 9. b3 cxd4 10. exd4 Qc7 11. c4 Nxe5 12. dxe5 Bxe5 13. Bxe5 Qxe5 14. Na3 d4 15. Qd3 a6 16. Nc2 Rd8 17. Bf3 Rb8 18. Rfe1 Qd6 19. Re2 e5 20. Rae1 Re8');
    // 21.Nxd4?? Bd7 (the rook on b8 now guards e8) 22.Bd5 exd4
    const bd7 = ['c8d7', 'f3d5', 'e5d4', 'e2e8', 'b8e8', 'e1e8', 'f6e8', 'd5b7'];
    const takes: MoveContext = {
      fenBefore: game.fen(),
      playedUci: 'c2d4',
      before: evalOf([['g2g4', 'h7h6', 'f3g2'], cp(-94)]),
      after: evalOf([bd7, cp(512)]),
    };
    expect(moveFacts(takes, 'blunder', 40)?.allows).toEqual({
      motif: { kind: 'material', piece: 'n', square: 'd4' },
      line: ['Bd7', 'Bd5', 'exd4'],
      firstPly: 41,
    });
    // 21...Bxh3?, when 21...Bd7 won the knight
    game.move('Nxd4');
    const grabs: MoveContext = {
      fenBefore: game.fen(),
      playedUci: 'c8h3',
      before: evalOf([bd7, cp(512)]),
      after: evalOf([['g2h3', 'e5d4', 'e2e8', 'f6e8', 'f3b7'], cp(17)]),
    };
    expect(moveFacts(grabs, 'blunder', 41)?.missed).toEqual({
      motif: { kind: 'material', piece: 'n', square: 'd4' },
      line: ['Bd7', 'Bd5', 'exd4'],
      firstPly: 41,
    });
  });

  it("doesn't call taking back what was just taken a missed win", () => {
    // 1.e4 e5 2.Nf3 Nc6 3.Bb5 a6 4.Bxc6 Nf6?: 4...dxc6 would only take the bishop back
    const ctx: MoveContext = {
      fenBefore: fenAfter(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6']),
      playedUci: 'g8f6',
      before: evalOf([['d7c6', 'e1g1'], cp(0)]),
      after: evalOf([['c6b5'], cp(300)]),
    };
    expect(moveFacts(ctx, 'mistake', 7)?.missed?.motif).toEqual({ kind: 'hanging', piece: 'b', square: 'c6' });
    expect(moveFacts({ ...ctx, previousMove: { to: 'c6', captured: 'n' } }, 'mistake', 7)?.missed).toBeUndefined();
  });

  it('names a sacrifice the reply line declines, as taking it runs into a fork', () => {
    // 10.Qxh6?? Bxf2+ 11.Kd1: 11.Kxf2 Ng4+ forks the king and the queen (the line as cut short by the search)
    const ctx: MoveContext = {
      fenBefore: 'r1b1k1r1/pppp1p1p/5q1p/2b1nN2/4P3/2P5/PP1Q1PPP/RN2KB1R w KQq - 0 10',
      playedUci: 'd2h6',
      before: evalOf([['f5e3', 'f6f4'], cp(-60)]),
      after: evalOf([['c5f2', 'e1d1'], cp(373)]),
    };
    expect(moveFacts(ctx, 'blunder', 18)?.allows).toEqual({
      motif: { kind: 'fork', attacker: 'n', targets: ['k', 'q'] },
      line: ['Bxf2+', 'Kxf2', 'Ng4+'],
      firstPly: 19,
      at: 2,
      sacrifice: 'b',
    });
  });

  it('reads a good move from the search after it when the one before was cut short', () => {
    // The Fried Liver, 9.a3 Nxc2+: the search before printed only Nxc2+ Kd1
    const fork: MoveContext = {
      fenBefore: fenAfter(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5', 'exd5', 'Nxd5', 'Nxf7', 'Kxf7', 'Qf3+', 'Ke6', 'Nc3', 'Ncb4', 'a3']),
      playedUci: 'b4c2',
      before: evalOf([['b4c2', 'e1d1'], cp(106)]),
      after: evalOf([['e1d1', 'c2a1', 'c3d5', 'e6d6', 'd2d4', 'c7c6'], cp(-100)]),
    };
    expect(moveFacts(fork, 'only')?.gets?.motif).toEqual({ kind: 'fork', attacker: 'n', targets: ['k', 'r'] });
  });

  it('counts a mate found after the move with the move itself', () => {
    // 1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6?? 4.Qxf7#: after 3.Qh5 the search sees Black mated in 1
    const mate: MoveContext = {
      fenBefore: fenAfter(['e4', 'e5', 'Bc4', 'Nc6']),
      playedUci: 'd1h5',
      before: evalOf([['d1h5'], cp(50)]),
      after: evalOf([['g8f6', 'h5f7'], { type: 'mate', value: -1 }]),
    };
    expect(moveFacts(mate, 'best')?.gets).toEqual({ motif: { kind: 'mate', moves: 2 }, line: ['Nf6', 'Qxf7#'], firstPly: 1 });
  });
});
