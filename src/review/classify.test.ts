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

  it('inaccuracy (5–10), mistake (10+) when no material is lost, however big the loss', () => {
    // A quiet move outside the engine's lines: judged by the evaluation after it
    expect(classifyMove(ctx(ITALIAN, 'h2h3', before, evalOf(['d7d5', cp(50)])))).toBe('inaccuracy');
    expect(classifyMove(ctx(ITALIAN, 'h2h3', before, evalOf(['d7d5', cp(110)])))).toBe('mistake');
    // Giving up no material and allowing no mate, the position only gets worse: never a blunder
    expect(classifyMove(ctx(ITALIAN, 'h2h3', before, evalOf(['d7d5', cp(200)])))).toBe('mistake');
    expect(classifyMove(ctx(ITALIAN, 'h2h3', before, evalOf(['d7d5', cp(800)])))).toBe('mistake');
  });

  it("a loss of 10+ right after the opponent's mistake, blunder or miss is a miss", () => {
    for (const previousClass of ['mistake', 'blunder', 'miss'] as const) {
      expect(classifyMove(ctx(ITALIAN, 'h2h3', before, evalOf(['d7d5', cp(800)]), { previousClass }))).toBe('miss');
      // Just past 10 win-%
      expect(classifyMove(ctx(ITALIAN, 'h2h3', before, evalOf(['d7d5', cp(120)]), { previousClass }))).toBe('miss');
      // An inaccuracy's loss (about 6) stays an inaccuracy
      expect(classifyMove(ctx(ITALIAN, 'h2h3', before, evalOf(['d7d5', cp(60)]), { previousClass }))).toBe('inaccuracy');
    }
    // Not after an inaccuracy, and not when losing under 5
    expect(classifyMove(ctx(ITALIAN, 'h2h3', before, evalOf(['d7d5', cp(800)]), { previousClass: 'inaccuracy' }))).toBe('mistake');
    expect(classifyMove(ctx(ITALIAN, 'b1c3', before, evalOf(['g8f6', cp(0)]), { previousClass: 'blunder' }))).toBe('good');
  });

  it('the thresholds themselves: just past 5 and 10 win-%', () => {
    // Losses of about 6, 11, 18, 23 and 25.5 points
    const lossAfter = (afterCp: number) => winPercent(cp(35)) - (100 - winPercent(cp(afterCp)));
    for (const [afterCp, expected, min, max] of [
      [60, 'inaccuracy', 5, 10],
      [120, 'mistake', 10, 15],
      [170, 'mistake', 15, 25],
      [230, 'mistake', 20, 24],
      [260, 'mistake', 24, 28],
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
    // Without an error before it, a loss of 46 points that keeps own material is a mistake
    expect(classifyMove(ctx(HANGING_QUEEN, 'd2d3', takeQueen, after))).toBe('mistake');
  });

  it('a loss that gives up own material is a blunder', () => {
    // Ng5 hangs the knight to the queen (here the queen isn't hanging: no error before it)
    const after = evalOf([['h4g5', 'd2d3'], cp(900)]);
    expect(classifyMove(ctx(HANGING_QUEEN, 'f3g5', takeQueen, after))).toBe('blunder');
  });

  it('giving up own material is a blunder only from a loss of 20', () => {
    // The same Ng5 where the queen doesn't hang: about 16 and 22.5 win-% lost
    const before = evalOf([['b1c3', 'h4e7'], cp(100)], [['d2d3', 'h4e7'], cp(80)]);
    expect(classifyMove(ctx(HANGING_QUEEN, 'f3g5', before, evalOf([['h4g5', 'd2d3'], cp(80)])))).toBe('mistake');
    expect(classifyMove(ctx(HANGING_QUEEN, 'f3g5', before, evalOf([['h4g5', 'd2d3'], cp(150)])))).toBe('blunder');
  });

  it('a miss that also gives up own material is a blunder', () => {
    // Ng5 misses the queen and hangs the knight to it
    const after = evalOf([['h4g5', 'd2d3'], cp(900)]);
    expect(classifyMove(ctx(HANGING_QUEEN, 'f3g5', takeQueen, after, { previousClass: 'blunder' }))).toBe('blunder');
  });

  it("missing a mate after the opponent's blunder is a miss", () => {
    const before = evalOf(['f1b5', mate(3)], ['f1c4', cp(300)]);
    const after = evalOf(['d7d6', cp(-300)]);
    expect(classifyMove(ctx(ITALIAN, 'h2h3', before, after, { previousClass: 'blunder' }))).toBe('miss');
    // Without an error before it, it is judged by the loss
    expect(classifyMove(ctx(ITALIAN, 'h2h3', before, after))).toBe('mistake');
  });
});

describe('classifyMove: own material and draws', () => {
  /** 1.e4 e5 2.Nf3 Nc6 3.Bb5 Nf6 4.Bxc6: Black to move, a knight down until it takes back */
  const EXCHANGE = 'r1bqkb1r/pppp1ppp/2B2n2/4p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 0 4';
  /** White's knight on a8 is lost whatever White plays */
  const TRAPPED = 'N2k4/p1p5/8/8/8/8/5PPP/6K1 w - - 0 1';

  it('not taking back a piece the opponent just took gives it up: a blunder', () => {
    const before = evalOf([['d7c6', 'e1g1'], cp(0)]);
    // h6 leaves the bishop on c6, and it gets away
    const after = evalOf([['c6a4'], cp(250)]);
    const justTook = { to: 'c6', captured: 'n' };
    expect(classifyMove(ctx(EXCHANGE, 'h7h6', before, after, { previousMove: justTook }))).toBe('blunder');
    // Without knowing the opponent just took it, the knight looks already lost: a mistake
    expect(classifyMove(ctx(EXCHANGE, 'h7h6', before, after))).toBe('mistake');
  });

  it('a piece lost whatever is played is not given up by the move', () => {
    // The best line loses the knight too (Nb6 axb6); h3 lets the king take it
    const before = evalOf([['a8b6', 'a7b6', 'g1f1'], cp(100)]);
    const after = evalOf([['d8c8', 'g1h2', 'c8b8', 'h2g1', 'b8a8', 'g1h1'], cp(150)]);
    expect(classifyMove(ctx(TRAPPED, 'h2h3', before, after))).toBe('mistake');
  });

  it('letting a winning position be drawn by rule is a blunder', () => {
    // +2.5 (winning, 71%), and Qg6 stalemates: a loss of 21.5, under the plain blunder threshold
    const STALEMATE = '7k/8/5K2/8/8/8/8/6Q1 w - - 0 1';
    const before = evalOf(['g1g7', cp(250)]);
    const after = terminalEval('7k/8/5KQ1/8/8/8/8/8 b - - 1 1')!;
    expect(after.lines[0].score).toEqual(cp(0));
    expect(classifyMove(ctx(STALEMATE, 'g1g6', before, after, { drawnAfter: true }))).toBe('blunder');
    expect(classifyMove(ctx(STALEMATE, 'g1g6', before, after))).toBe('mistake');
    // Not winning before: a draw is no blunder
    const level = evalOf(['g1g7', cp(30)]);
    expect(classifyMove(ctx(STALEMATE, 'g1g6', level, after, { drawnAfter: true }))).not.toBe('blunder');
  });

  it("the game's final position drawn by rule is scored as a draw", () => {
    expect(terminalEval('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', true)?.lines[0].score).toEqual(cp(0));
    expect(terminalEval('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3')).toBeNull();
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

  describe('a piece the opponent could already win is not sacrificed again', () => {
    // 6...Nh6 7.Bxh6 Qh4+: Black didn't take the bishop back, and 8.Ng3 blocks the check.
    // Qxh6 only takes back the knight's worth: White was a knight up, not giving anything
    const beforeCheck = 'rn1qkb1r/pbpp1ppp/4p2B/1B2P3/3P4/5P2/PPP1N1PP/RN1QK2R b KQkq - 0 7';
    const check = 'rn2kb1r/pbpp1ppp/4p2B/1B2P3/3P3q/5P2/PPP1N1PP/RN1QK2R w KQkq - 1 8';
    const blockBest = evalOf(['e2g3', cp(130)], ['g2g3', cp(60)]);
    const takeBack = evalOf(['h4h6', cp(-130)]);

    it('a capture taken back a move late', () => {
      expect(classifyMove(ctx(check, 'e2g3', blockBest, takeBack, { previousFen: beforeCheck }))).toBe('best');
      // Without the earlier position (the first moves) the rule can't tell
      expect(classifyMove(ctx(check, 'e2g3', blockBest, takeBack))).toBe('brilliant');
    });

    it('however many moves the opponent puts it off (7.Bxh6 Bb4+ 8.c3 Qh4+ 9.Ng3)', () => {
      const beforeSecondCheck = 'rn1qk2r/pbpp1ppp/4p2B/1B2P3/1b1P4/2P2P2/PP2N1PP/RN1QK2R b KQkq - 0 8';
      const secondCheck = 'rn2k2r/pbpp1ppp/4p2B/1B2P3/1b1P3q/2P2P2/PP2N1PP/RN1QK2R w KQkq - 1 9';
      expect(classifyMove(ctx(secondCheck, 'e2g3', blockBest, takeBack, { previousFen: beforeSecondCheck }))).toBe('best');
    });

    it('a piece offered earlier and still not taken', () => {
      // 3.Ng5 offered the knight to the queen, 3...a6 declined; 4.d3 leaves it there
      const offered = 'r1bqkbnr/pppp1ppp/2n5/4p1N1/4P3/8/PPPP1PPP/RNBQKB1R b KQkq - 3 3';
      const declined = 'r1bqkbnr/1ppp1ppp/p1n5/4p1N1/4P3/8/PPPP1PPP/RNBQKB1R w KQkq - 0 4';
      const before = evalOf(['d2d3', cp(40)], ['f1c4', cp(35)]);
      expect(classifyMove(ctx(declined, 'd2d3', before, evalOf(['h7h6', cp(-40)]), { previousFen: offered }))).toBe('best');
    });

    it('a piece the opponent just attacked and the move leaves is a sacrifice', () => {
      // 3...e4 attacks the knight on f3; 4.d4 leaves it
      const beforeAttack = 'r1bqkbnr/pppp1ppp/2n5/4p3/8/5N2/PPPPPPPP/RNBQKB1R b KQkq - 3 3';
      const attacked = 'r1bqkbnr/pppp1ppp/2n5/8/4p3/5N2/PPPPPPPP/RNBQKB1R w KQkq - 0 4';
      const before = evalOf(['d2d4', cp(40)], ['f3g5', cp(35)]);
      expect(classifyMove(ctx(attacked, 'd2d4', before, evalOf(['e4f3', cp(-40)]), { previousFen: beforeAttack }))).toBe(
        'brilliant'
      );
    });

    it('a piece the move leaves undefended is a sacrifice', () => {
      // The knight on g5 was defended by the h4 pawn (Qxg5 hxg5 lost the queen); 5.h5 takes that away
      const defended = 'r1bqkbnr/pppp1ppp/2n5/4p1N1/4P2P/8/PPPP1PP1/RNBQKB1R b KQkq - 0 4';
      const now = 'r1bqkbnr/1ppp1ppp/p1n5/4p1N1/4P2P/8/PPPP1PP1/RNBQKB1R w KQkq - 0 5';
      const before = evalOf(['h4h5', cp(40)], ['d2d3', cp(35)]);
      expect(classifyMove(ctx(now, 'h4h5', before, evalOf(['h7h6', cp(-40)]), { previousFen: defended }))).toBe('brilliant');
    });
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

describe('book moves', () => {
  const inBook = { inBook: true };

  it('are theory whatever else they would be: best, inaccurate, forced, brilliant', () => {
    const best = evalOf(['f1b5', cp(30)], ['f1c4', cp(20)]);
    expect(classifyMove(ctx(ITALIAN, 'f1b5', best, evalOf(['a7a6', cp(-30)])))).toBe('best');
    expect(classifyMove(ctx(ITALIAN, 'f1b5', best, evalOf(['a7a6', cp(-30)]), inBook))).toBe('book');

    const inaccurate = evalOf(['g8f6', cp(50)]);
    expect(classifyMove(ctx(ITALIAN, 'h2h3', best, inaccurate))).toBe('inaccuracy');
    expect(classifyMove(ctx(ITALIAN, 'h2h3', best, inaccurate, inBook))).toBe('book');

    const forced = evalOf(['h1g2', cp(0)]);
    expect(classifyMove(ctx('7k/8/8/8/8/8/6q1/7K w - - 0 1', 'h1g2', forced, evalOf(['h8g8', cp(0)]), inBook))).toBe('book');

    const sacrifice = evalOf(['f3g5', cp(40)], ['f1b5', cp(30)]);
    expect(classifyMove(ctx(ITALIAN, 'f3g5', sacrifice, evalOf(['h7h6', cp(-40)])))).toBe('brilliant');
    expect(classifyMove(ctx(ITALIAN, 'f3g5', sacrifice, evalOf(['h7h6', cp(-40)]), inBook))).toBe('book');
  });

  it('stay a mistake, a miss or a blunder', () => {
    const best = evalOf(['f1b5', cp(30)], ['f1c4', cp(20)]);
    expect(classifyMove(ctx(ITALIAN, 'h2h3', best, evalOf(['g8f6', cp(130)]), inBook))).toBe('mistake');
    expect(classifyMove(ctx(ITALIAN, 'h2h3', best, evalOf(['g8f6', cp(130)]), { ...inBook, previousClass: 'mistake' }))).toBe('miss');
    expect(classifyMove(ctx(ITALIAN, 'h2h3', best, evalOf(['g8f6', mate(3)]), inBook))).toBe('blunder');
  });
});
