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

  it('inaccuracy (5–10), mistake (10–20), blunder (20+), whatever the move loses', () => {
    // A quiet move outside the engine's lines: judged by the evaluation after it, about 6, 11, 24
    // and 45 win-% lost; it gives up no material, only the position
    expect(classifyMove(ctx(ITALIAN, 'h2h3', before, evalOf(['d7d5', cp(50)])))).toBe('inaccuracy');
    expect(classifyMove(ctx(ITALIAN, 'h2h3', before, evalOf(['d7d5', cp(110)])))).toBe('mistake');
    expect(classifyMove(ctx(ITALIAN, 'h2h3', before, evalOf(['d7d5', cp(250)])))).toBe('blunder');
    expect(classifyMove(ctx(ITALIAN, 'h2h3', before, evalOf(['d7d5', cp(800)])))).toBe('blunder');
  });

  describe("after the opponent's mistake or blunder", () => {
    // The game was level before the opponent's error (50 win-%); now White has +4.00 (81 win-%)
    const previousBefore = evalOf(['g8f6', cp(0)]);
    const chance = evalOf(['f1b5', cp(400)], ['f1c4', cp(380)]);
    const after = (afterCp: number, extra: Partial<MoveContext> = {}) =>
      classifyMove(ctx(ITALIAN, 'h2h3', chance, evalOf(['d7d5', cp(afterCp)]), { previousBefore, ...extra }));

    it('letting the chance go is a miss while the mover stays less than 10 below where the game was', () => {
      for (const previousClass of ['mistake', 'blunder'] as const) {
        // Back to +0.50 (about 27 lost), and to +2.00 (about 14 lost), still above the level
        expect(after(-50, { previousClass })).toBe('miss');
        expect(after(-200, { previousClass })).toBe('miss');
      }
      // All the way back to level: about 31 lost, 30+, a blunder
      expect(after(0, { previousClass: 'blunder' })).toBe('blunder');
    });

    it('further below where the game was, it is a mistake (10+) or a blunder (20+) of its own', () => {
      // White had +1.10 (60 win-%) before Black's error and +3.00 after it; h3 leaves −0.20:
      // about 12 below where the game was, 27 lost
      const smaller = evalOf(['f1b5', cp(300)], ['f1c4', cp(280)]);
      const wasAhead = evalOf(['g8f6', cp(-110)]);
      expect(classifyMove(ctx(ITALIAN, 'h2h3', smaller, evalOf(['d7d5', cp(20)]), { previousBefore: wasAhead, previousClass: 'blunder' }))).toBe('mistake');
      // About 21.5 below the level
      expect(after(250, { previousClass: 'blunder' })).toBe('blunder');
    });

    it('a smaller loss stays an inaccuracy, a still smaller one good', () => {
      // About 6 lost
      expect(after(-300, { previousClass: 'blunder' })).toBe('inaccuracy');
      expect(classifyMove(ctx(ITALIAN, 'b1c3', before, evalOf(['g8f6', cp(0)]), { previousClass: 'blunder', previousBefore }))).toBe('good');
    });

    it('not after an inaccuracy or a miss (a miss only goes back to where the game was): the loss itself counts', () => {
      expect(after(0, { previousClass: 'inaccuracy' })).toBe('blunder');
      expect(after(0, { previousClass: 'miss' })).toBe('blunder');
      expect(after(-200, { previousClass: 'miss' })).toBe('mistake');
    });
  });

  it('the thresholds themselves: just past 5, 10 and 20 win-%', () => {
    // Losses of about 6, 11, 18, 23 and 25.5 points
    const lossAfter = (afterCp: number) => winPercent(cp(35)) - (100 - winPercent(cp(afterCp)));
    for (const [afterCp, expected, min, max] of [
      [60, 'inaccuracy', 5, 10],
      [120, 'mistake', 10, 15],
      [170, 'mistake', 15, 20],
      [230, 'blunder', 20, 24],
      [260, 'blunder', 24, 28],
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

describe('classifyMove: our own blunder rules', () => {
  it("a loss of 30+ is always a blunder, also for a mover still ahead, also after the opponent's error", () => {
    // +9.00 (96.5 win-%) down to +0.50 (54.6): about 42 lost
    const winning = evalOf(['f1b5', cp(900)], ['f1c4', cp(880)]);
    expect(classifyMove(ctx(ITALIAN, 'h2h3', winning, evalOf(['d7d5', cp(-50)])))).toBe('blunder');
    const previousBefore = evalOf(['g8f6', cp(-600)]);
    expect(classifyMove(ctx(ITALIAN, 'h2h3', winning, evalOf(['d7d5', cp(-50)]), { previousClass: 'blunder', previousBefore }))).toBe('blunder');
  });

  it('a move that starts and ends within ±2.00 is at most a mistake, even losing 30+', () => {
    // +2.00 down to −1.90: about 34 lost, both inside the band
    const two = evalOf(['f1b5', cp(200)], ['f1c4', cp(190)]);
    expect(classifyMove(ctx(ITALIAN, 'h2h3', two, evalOf(['d7d5', cp(190)])))).toBe('mistake');
    // ending outside it (−2.50, about 39 lost) or starting outside it (+2.50 to −1.90, about 38 lost): a blunder
    expect(classifyMove(ctx(ITALIAN, 'h2h3', two, evalOf(['d7d5', cp(250)])))).toBe('blunder');
    const twoHalf = evalOf(['f1b5', cp(250)], ['f1c4', cp(240)]);
    expect(classifyMove(ctx(ITALIAN, 'h2h3', twoHalf, evalOf(['d7d5', cp(190)])))).toBe('blunder');
  });
});

describe('classifyMove: blunder and miss', () => {
  it('a big loss is a blunder only when it leaves the opponent ahead or the game level', () => {
    // White is winning (+9.00, 96.5 win-%); h3 loses 29 or more
    const winning = evalOf(['f1b5', cp(900)], ['f1c4', cp(880)]);
    // Still +2.00 after it (about 29 lost): a mistake
    expect(classifyMove(ctx(ITALIAN, 'h2h3', winning, evalOf(['d7d5', cp(-200)])))).toBe('mistake');
    // Level or Black ahead: a blunder
    expect(classifyMove(ctx(ITALIAN, 'h2h3', winning, evalOf(['d7d5', cp(0)])))).toBe('blunder');
    expect(classifyMove(ctx(ITALIAN, 'h2h3', winning, evalOf(['d7d5', cp(150)])))).toBe('blunder');
  });

  it("after the opponent's error too, a blunder leaves the opponent ahead or the game level", () => {
    // White was at +4.00 before Black's error and +6.00 after it; h3 leaves +1.50 (about 18 below +4.00,
    // 27 lost): a mistake, the mover still ahead
    const previousBefore = evalOf(['g8f6', cp(-400)]);
    const winning = evalOf(['f1b5', cp(600)], ['f1c4', cp(580)]);
    expect(classifyMove(ctx(ITALIAN, 'h2h3', winning, evalOf(['d7d5', cp(-150)]), { previousClass: 'blunder', previousBefore }))).toBe('mistake');
    expect(classifyMove(ctx(ITALIAN, 'h2h3', winning, evalOf(['d7d5', cp(50)]), { previousClass: 'blunder', previousBefore }))).toBe('blunder');
  });

  it('a move that allows mate is a blunder', () => {
    const before = evalOf(['f1b5', cp(35)], ['f1c4', cp(25)]);
    expect(classifyMove(ctx(ITALIAN, 'h2h3', before, evalOf(['d8h4', mate(2)])))).toBe('blunder');
  });

  // Taking the queen (Nxh4) wins 9 points; White plays something else
  const takeQueen = evalOf([['f3h4', 'd7d6'], cp(900)], [['b1c3', 'h4e7'], cp(20)]);

  it('not taking a queen the opponent gave away is a miss when the game goes back to where it was', () => {
    const previousBefore = evalOf(['d8h4', cp(0)]);
    // d3 lets the queen escape and keeps +2.00: about 29 win-% lost, above where the game was
    const keeps = evalOf([['h4f6', 'b1c3'], cp(-200)]);
    expect(classifyMove(ctx(HANGING_QUEEN, 'd2d3', takeQueen, keeps, { previousClass: 'blunder', previousBefore }))).toBe('miss');
    // All the way back to level: about 46 lost, 30+, so a blunder after all
    const level = evalOf([['h4f6', 'b1c3'], cp(0)]);
    expect(classifyMove(ctx(HANGING_QUEEN, 'd2d3', takeQueen, level, { previousClass: 'blunder', previousBefore }))).toBe('blunder');
    expect(classifyMove(ctx(HANGING_QUEEN, 'd2d3', takeQueen, level))).toBe('blunder');
  });

  it("letting a smaller chance go after the opponent's blunder is a miss", () => {
    // White could win a pawn's worth more: about 12 win-% lost
    const before = evalOf(['f1b5', cp(250)], ['f1c4', cp(100)]);
    const after = evalOf(['d7d6', cp(-100)]);
    expect(classifyMove(ctx(ITALIAN, 'h2h3', before, after, { previousClass: 'blunder', previousBefore: evalOf(['g8f6', cp(0)]) }))).toBe('miss');
    // Without an error before it, it is a mistake
    expect(classifyMove(ctx(ITALIAN, 'h2h3', before, after))).toBe('mistake');
  });
});

describe('terminalEval', () => {
  it('scores a stalemate as a draw', () => {
    const after = terminalEval('7k/8/5KQ1/8/8/8/8/8 b - - 1 1')!;
    expect(after.lines[0].score).toEqual(cp(0));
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
    expect(classifyMove(ctx(ITALIAN, 'h2h3', best, evalOf(['g8f6', cp(130)]), { ...inBook, previousClass: 'mistake', previousBefore: evalOf(['g8f6', cp(100)]) }))).toBe('miss');
    expect(classifyMove(ctx(ITALIAN, 'h2h3', best, evalOf(['g8f6', mate(3)]), inBook))).toBe('blunder');
  });
});
