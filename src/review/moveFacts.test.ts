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
