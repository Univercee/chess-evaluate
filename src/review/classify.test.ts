import { describe, expect, it } from 'vitest';
import type { StockfishScore } from '../hooks/useStockfish';
import { classifyMove, isForcedMove, MoveContext, moveWinLoss, PositionEval, terminalEval, winPercent } from './classify';

const cp = (value: number): StockfishScore => ({ type: 'cp', value });
const mate = (value: number): StockfishScore => ({ type: 'mate', value });
/** Engine lines: [first move of the line (or the whole line), score] */
const evalOf = (...lines: [string | string[], StockfishScore][]): PositionEval => ({
  lines: lines.map(([pv, score]) => ({ score, pv: Array.isArray(pv) ? pv : [pv] })),
});

/** 1.e4 e5 2.Nf3 Nc6, White to move: quiet, material level */
const ITALIAN = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
/** Black's queen on h4 hangs to Nf3 (Black just blundered it) */
const HANGING_QUEEN = 'rnb1kbnr/pppp1ppp/8/4p3/4P2q/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3';

function ctx(fenBefore: string, playedUci: string, before: PositionEval, after: PositionEval, extra: Partial<MoveContext> = {}): MoveContext {
  return { fenBefore, playedUci, before, after, ...extra };
}

describe('winPercent', () => {
  it('is 50 for an equal position and rises with the score', () => {
    expect(winPercent(cp(0))).toBe(50);
    expect(winPercent(cp(100))).toBeGreaterThan(50);
    expect(winPercent(cp(-100))).toBeCloseTo(100 - winPercent(cp(100)), 10);
  });

  it('caps centipawns at ±1000, the value of a mate', () => {
    expect(winPercent(cp(5000))).toBe(winPercent(cp(1000)));
    expect(winPercent(mate(3))).toBe(winPercent(cp(1000)));
    expect(winPercent(mate(-2))).toBe(winPercent(cp(-1000)));
    // Mate 0: the side to move is already checkmated
    expect(winPercent(mate(0))).toBe(winPercent(cp(-1000)));
  });
});

describe('moveWinLoss', () => {
  it("takes the played move's value from the same search when it is one of the lines", () => {
    const result = moveWinLoss({ playedUci: 'f1c4', before: evalOf(['f1b5', cp(50)], ['f1c4', cp(20)]), after: evalOf(['g8f6', cp(-300)]) });
    expect(result?.winAfter).toBe(winPercent(cp(20)));
    expect(result?.loss).toBeCloseTo(winPercent(cp(50)) - winPercent(cp(20)), 10);
  });

  it("otherwise uses the evaluation after the move, from the mover's side", () => {
    const result = moveWinLoss({ playedUci: 'h2h3', before: evalOf(['f1b5', cp(50)]), after: evalOf(['g8f6', cp(80)]) });
    expect(result?.winAfter).toBeCloseTo(100 - winPercent(cp(80)), 10);
  });

  it('is null without an evaluation', () => {
    expect(moveWinLoss({ playedUci: 'e2e4', before: { lines: [] }, after: evalOf(['e7e5', cp(0)]) })).toBeNull();
  });
});

describe('isForcedMove', () => {
  it('detects a position with a single legal move', () => {
    // The king in check from the queen next to it can only take it
    expect(isForcedMove('7k/8/8/8/8/8/6q1/7K w - - 0 1')).toBe(true);
    expect(isForcedMove(ITALIAN)).toBe(false);
  });
});

describe('classifyMove: by the win-% lost', () => {
  // Best line 35, alternatives close behind: nothing special about any single move
  const before = evalOf(['f1b5', cp(35)], ['f1c4', cp(25)], ['b1c3', cp(0)]);

  it('forced, best, excellent, good', () => {
    expect(classifyMove(ctx('7k/8/8/8/8/8/6q1/7K w - - 0 1', 'h1g2', before, evalOf(['h8g8', cp(0)])))).toBe('forced');
    expect(classifyMove(ctx(ITALIAN, 'f1b5', before, evalOf(['a7a6', cp(-35)])))).toBe('best');
    expect(classifyMove(ctx(ITALIAN, 'f1c4', before, evalOf(['g8f6', cp(-25)])))).toBe('excellent');
    expect(classifyMove(ctx(ITALIAN, 'b1c3', before, evalOf(['g8f6', cp(0)])))).toBe('good');
  });

  it('inaccuracy (5–10), mistake (10–15), blunder (15+)', () => {
    // A quiet move outside the engine's lines: judged by the evaluation after it
    expect(classifyMove(ctx(ITALIAN, 'h2h3', before, evalOf(['d7d5', cp(50)])))).toBe('inaccuracy');
    expect(classifyMove(ctx(ITALIAN, 'h2h3', before, evalOf(['d7d5', cp(110)])))).toBe('mistake');
    expect(classifyMove(ctx(ITALIAN, 'h2h3', before, evalOf(['d7d5', cp(300)])))).toBe('blunder');
  });

  it('the thresholds themselves: just past 5, 10 and 15 win-%', () => {
    // Losses of about 6, 11 and 18 points: each lands in the next class up
    const lossAfter = (afterCp: number) => winPercent(cp(35)) - (100 - winPercent(cp(afterCp)));
    for (const [afterCp, expected, min, max] of [
      [60, 'inaccuracy', 5, 10],
      [120, 'mistake', 10, 15],
      [170, 'blunder', 15, 25],
    ] as const) {
      expect(lossAfter(afterCp)).toBeGreaterThan(min);
      expect(lossAfter(afterCp)).toBeLessThan(max);
      expect(classifyMove(ctx(ITALIAN, 'h2h3', before, evalOf(['d7d5', cp(afterCp)])))).toBe(expected);
    }
  });

  it('is null without an evaluation', () => {
    expect(classifyMove(ctx(ITALIAN, 'h2h3', { lines: [] }, evalOf(['d7d5', cp(0)])))).toBeNull();
  });
});

describe('classifyMove: blunder and miss', () => {
  it('a move that allows mate is a blunder', () => {
    const before = evalOf(['f1b5', cp(35)], ['f1c4', cp(25)]);
    expect(classifyMove(ctx(ITALIAN, 'h2h3', before, evalOf(['d8h4', mate(2)])))).toBe('blunder');
  });

  // Taking the queen (Nxh4) wins 9 points; White plays something else
  const takeQueen = evalOf([['f3h4', 'd7d6'], cp(900)], [['b1c3', 'h4e7'], cp(20)]);

  it('not taking material the opponent gave away is a miss', () => {
    // d3 keeps White's own material: the queen just escapes
    const after = evalOf([['h4f6', 'b1c3'], cp(0)]);
    expect(classifyMove(ctx(HANGING_QUEEN, 'd2d3', takeQueen, after, { previousClass: 'blunder' }))).toBe('miss');
    // Without the opponent's error it's just a big loss: a blunder
    expect(classifyMove(ctx(HANGING_QUEEN, 'd2d3', takeQueen, after))).toBe('blunder');
  });

  it('a miss that also gives up own material is a blunder', () => {
    // Ng5 misses the queen and hangs the knight to it
    const after = evalOf([['h4g5', 'd2d3'], cp(900)]);
    expect(classifyMove(ctx(HANGING_QUEEN, 'f3g5', takeQueen, after, { previousClass: 'blunder' }))).toBe('blunder');
  });

  it('missing a mate after the opponent erred is a miss', () => {
    const before = evalOf(['f1b5', mate(3)], ['f1c4', cp(300)]);
    const after = evalOf(['d7d6', cp(-300)]);
    expect(classifyMove(ctx(ITALIAN, 'h2h3', before, after, { previousClass: 'mistake' }))).toBe('miss');
  });
});

describe('classifyMove: brilliant and only move', () => {
  it('a sound piece sacrifice is brilliant', () => {
    // Ng5 can be taken by the queen; the engine likes it anyway
    const before = evalOf(['f3g5', cp(40)], ['f1b5', cp(35)]);
    expect(classifyMove(ctx(ITALIAN, 'f3g5', before, evalOf(['h7h6', cp(-40)])))).toBe('brilliant');
  });

  it('giving up a pawn is not a sacrifice', () => {
    // d4 can be taken by the e5 pawn
    const before = evalOf(['d2d4', cp(40)], ['f1b5', cp(35)]);
    expect(classifyMove(ctx(ITALIAN, 'd2d4', before, evalOf(['e5d4', cp(-40)])))).toBe('best');
  });

  it('a sacrifice that loses too much is not brilliant', () => {
    const before = evalOf(['f1b5', cp(40)], ['f3g5', cp(-60)]);
    expect(classifyMove(ctx(ITALIAN, 'f3g5', before, evalOf(['d8g5', cp(60)])))).not.toBe('brilliant');
  });

  it('when already well ahead, a sacrifice must not lower the evaluation', () => {
    // Black has no a8 rook: White is 5 points up
    const ahead = '2bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w Kk - 2 3';
    const slightlyWorse = evalOf(['f1b5', cp(300)], ['f3g5', cp(290)]);
    expect(classifyMove(ctx(ahead, 'f3g5', slightlyWorse, evalOf(['h7h6', cp(-290)])))).toBe('excellent');
    const best = evalOf(['f3g5', cp(300)], ['f1b5', cp(290)]);
    expect(classifyMove(ctx(ahead, 'f3g5', best, evalOf(['h7h6', cp(-300)])))).toBe('brilliant');
  });

  it('in the endgame a sacrifice is brilliant only as the single strong move', () => {
    // Rd7 offers the rook to the king
    const endgame = '4k3/8/8/p7/8/8/3R4/4K3 w - - 0 1';
    const alternativesClose = evalOf(['d2d7', cp(50)], ['d2d4', cp(45)]);
    expect(classifyMove(ctx(endgame, 'd2d7', alternativesClose, evalOf(['e8d7', cp(-50)])))).toBe('best');
    const onlyStrong = evalOf(['d2d7', cp(50)], ['d2d4', cp(-200)]);
    expect(classifyMove(ctx(endgame, 'd2d7', onlyStrong, evalOf(['e8d7', cp(-50)])))).toBe('brilliant');
  });

  it('only move: every alternative is at least 10 win-% worse', () => {
    const before = evalOf(['f1b5', cp(50)], ['f1c4', cp(-150)]);
    expect(classifyMove(ctx(ITALIAN, 'f1b5', before, evalOf(['a7a6', cp(-50)])))).toBe('only');
  });

  it('a plain recapture is never the only move', () => {
    // 3.d4 exd4: Nxd4 takes back on d4
    const fen = 'r1bqkbnr/pppp1ppp/2n5/8/3pP3/5N2/PPP2PPP/RNBQKB1R w KQkq - 0 4';
    const before = evalOf(['f3d4', cp(40)], ['c2c3', cp(-150)]);
    const previousMove = { to: 'd4', captured: 'p' };
    expect(classifyMove(ctx(fen, 'f3d4', before, evalOf(['g8f6', cp(-40)]), { previousMove }))).toBe('best');
  });
});

describe('terminalEval', () => {
  it('scores checkmate and stalemate, and nothing else', () => {
    // Fool's mate
    expect(terminalEval('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3')?.lines[0].score).toEqual(mate(0));
    expect(terminalEval('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')?.lines[0].score).toEqual(cp(0));
    expect(terminalEval(ITALIAN)).toBeNull();
  });
});
