import { describe, expect, it } from 'vitest';
import { winPercent, type MoveClass } from './classify';
import type { MoveComment } from './comment';
import { gameSeed, keepsPuddle, MascotInput, mascotReaction, POKE_LINES, POKE_PUDDLE_LINES, POKE_RAGE_LINES, pokeLine } from './mascot';
import I18N from '../i18n.ts?raw';
import { colorAt, startInfo } from '../startPosition';

function input(classes: (MoveClass | null)[], currentMoveIndex: number, extra: Partial<MascotInput> = {}): MascotInput {
  return {
    classes,
    comments: classes.map(() => null),
    moves: classes.map(() => 'e4'),
    currentMoveIndex,
    hasReview: true,
    isRunning: false,
    seed: 0,
    whiteWin: [],
    // Shade on the side of the shown move, unless a test says otherwise
    side: currentMoveIndex > 0 ? colorAt(currentMoveIndex - 1, startInfo()) : 'w',
    start: startInfo(),
    ...extra,
  };
}

describe('mascotReaction', () => {
  it('shows the face of the move class', () => {
    const classes: MoveClass[] = ['book', 'best', 'good', 'forced', 'excellent', 'inaccuracy', 'only', 'mistake', 'miss', 'brilliant', 'blunder'];
    const frames = classes.map((_, i) => mascotReaction(input(classes, i + 1)).frame);
    expect(frames).toEqual(['displeasure', 'displeasure', 'displeasure', 'idle', 'displeasure', 'irritation', 'joy', 'anger', 'anger', 'elation', 'shock']);
  });

  it('waits for the review, and has nothing to review in a pasted position', () => {
    expect(mascotReaction(input(['best'], 1, { hasReview: false }))).toEqual({ frame: 'idle', line: 'mascot.idle' });
    expect(mascotReaction(input([], 0, { hasReview: false }))).toEqual({ frame: 'idle', line: 'mascot.position' });
  });

  it('greets at the start, waits on a move not classified yet', () => {
    expect(mascotReaction(input(['best'], 0))).toEqual({ frame: 'idle', line: 'mascot.start' });
    expect(mascotReaction(input([null], 0, { isRunning: true }))).toEqual({ frame: 'idle', line: 'mascot.reviewing' });
    expect(mascotReaction(input([null], 1, { isRunning: true }))).toEqual({ frame: 'idle' });
  });

  it('takes the next line each time a class comes up on a side, never the same twice in a row', () => {
    // White's moves and Black's are counted apart
    const classes: MoveClass[] = ['best', 'best', 'book', 'best', 'best'];
    const white = [1, 3, 5].map((n) => mascotReaction(input(classes, n, { side: 'w' })).line);
    // a book move in a level game has its own group
    expect(white).toEqual(['mascot.rival.quiet.level.1', 'mascot.rival.book.level.1', 'mascot.rival.quiet.level.2']);
    const black = [2, 4].map((n) => mascotReaction(input(classes, n, { side: 'w' })).line);
    expect(black).toEqual(['mascot.player.quiet.level.1', 'mascot.player.quiet.level.2']);
    // Another game starts elsewhere in the list
    expect(mascotReaction(input(classes, 1, { seed: 2 })).line).toBe('mascot.rival.quiet.level.3');
  });

  it("reacts to the opponent's moves the other way round", () => {
    const classes: MoveClass[] = ['brilliant', 'only', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];
    // Shade on the side that didn't make the move
    const frames = classes.map((_, i) => mascotReaction(input(classes, i + 1, { side: colorAt(i, startInfo()) === 'w' ? 'b' : 'w' })).frame);
    // not evaluated: as in a level game, 0…+2
    expect(frames).toEqual(['shock', 'anger', 'displeasure', 'mockery', 'joy', 'joy', 'elation']);
    expect(mascotReaction(input(['blunder'], 1, { side: 'b' })).line).toBe('mascot.player.blunder.1');
  });

  it('tells whose move it is from where the game starts', () => {
    // Black moves first here: the first move is his when he is on Black's side
    const start = startInfo('4k3/8/8/8/8/8/8/4K2R b - - 0 1');
    expect(mascotReaction(input(['blunder'], 1, { side: 'b', start })).frame).toBe('shock');
    expect(mascotReaction(input(['blunder'], 1, { side: 'w', start })).frame).toBe('elation');
  });

  it('celebrates a mate whatever its class, and is sad to be mated', () => {
    const comments: (MoveComment | null)[] = [{ checkmate: true }];
    expect(mascotReaction(input(['only'], 1, { comments }))).toEqual({ frame: 'elation', line: 'mascot.end.mate.lose.1' });
    expect(mascotReaction(input(['only'], 1, { comments, side: 'b' }))).toEqual({ frame: 'disgust', line: 'mascot.end.mate.win.1' });
  });

  it('has lines of his own for a brilliant knight and a queen given away', () => {
    expect(mascotReaction(input(['brilliant'], 1, { moves: ['Nxe5'] })).line).toBe('mascot.brilliant.knight');
    expect(mascotReaction(input(['brilliant'], 1, { moves: ['Bxf7+'] })).line).toBe('mascot.rival.brilliant.behind.1');
    const queen: (MoveComment | null)[] = [{ allows: { gain: { kind: 'material', piece: 'q', count: 1 }, line: ['Nxh4'], firstPly: 1 } }];
    expect(mascotReaction(input(['blunder'], 1, { comments: queen }))).toEqual({ frame: 'shock', line: 'mascot.blunder.queen' });
    expect(mascotReaction(input(['blunder'], 1, { comments: queen, side: 'b' }))).toEqual({ frame: 'elation', line: 'mascot.opp.blunder.queen' });
    // The knight's line is for the other side's strike, not the player's
    expect(mascotReaction(input(['brilliant'], 1, { moves: ['Nxe5'], side: 'b' })).line).toBe('mascot.player.brilliant.level.1');
  });
});

describe('mascotReaction with one side clearly ahead', () => {
  // White's win-% after each move; Shade roots for Black here (side 'b'), the player is White
  const after = (white: number, plies: number) => [null, ...Array<number | null>(plies).fill(white)];

  it("reacts to the player's moves by the evaluation after them", () => {
    // the player (White) after the move: below −5, −5…−2, −2…0, 0…+2, +2…+5, above +5
    const stretches = [-600, -300, -100, 100, 300, 600].map((cp) => winPercent({ type: 'cp', value: cp }));
    const framesOf = (cls: MoveClass) => stretches.map((w) => mascotReaction(input([cls], 1, { side: 'b', whiteWin: after(w, 1) })).frame);
    expect(framesOf('best')).toEqual(['joy', 'mockery', 'displeasure', 'displeasure', 'irritation', 'sadness']);
    expect(framesOf('brilliant')).toEqual(['rage', 'rage', 'shock', 'shock', 'terror', 'despair']);
    expect(framesOf('miss')).toEqual(['joy', 'elation', 'joy', 'joy', 'anger', 'anger']);
    // the lines follow the same stretches
    const linesOf = (cls: MoveClass) => stretches.map((w) => mascotReaction(input([cls], 1, { side: 'b', whiteWin: after(w, 1) })).line);
    expect(linesOf('mistake')).toEqual(['lost', 'losing', 'losing', 'losing', 'ahead', 'winning'].map((g) => `mascot.player.mistake.${g}.1`));
    expect(linesOf('inaccuracy')).toEqual(['quiet.behind', 'quiet.behind', 'inaccuracy.level', 'inaccuracy.level', 'quiet.ahead', 'quiet.winning'].map((g) => `mascot.player.${g}.1`));
    // each stretch starts at its lower end: exactly level is 0…+2
    expect(mascotReaction(input(['only'], 1, { side: 'b', whiteWin: after(50, 1) })).frame).toBe('anger');
    expect(mascotReaction(input(['only'], 1, { side: 'b', whiteWin: after(stretches[0], 1) })).frame).toBe('displeasure');
  });

  it('gloats with the player behind, and changes the lines by the kind of move', () => {
    const classes: MoveClass[] = ['best', 'best', 'mistake'];
    const whiteWin = after(10, 3);
    expect(mascotReaction(input(classes, 1, { side: 'b', whiteWin })).line).toBe('mascot.player.quiet.behind.1');
    expect(mascotReaction(input(classes, 2, { side: 'b', whiteWin })).line).toBe('mascot.rival.quiet.behind.1');
    expect(mascotReaction(input(classes, 3, { side: 'b', whiteWin })).line).toBe('mascot.player.mistake.lost.1');
    // the player's error far behind only amuses him
    expect(mascotReaction(input(classes, 3, { side: 'b', whiteWin })).frame).toBe('mockery');
  });

  it('sulks with the player ahead, and rotates those lines too', () => {
    const classes: MoveClass[] = ['good', 'good', 'good', 'good'];
    const whiteWin = after(90, 4);
    expect(mascotReaction(input(classes, 2, { side: 'b', whiteWin })).line).toBe('mascot.rival.quiet.ahead.1');
    expect(mascotReaction(input(classes, 4, { side: 'b', whiteWin })).line).toBe('mascot.rival.quiet.ahead.2');
    expect(mascotReaction(input(classes, 3, { side: 'b', whiteWin })).line).toBe('mascot.player.quiet.winning.2');
  });

  it("reacts to the other side's moves by the evaluation after them, as blows against the player", () => {
    const stretches = [-600, -300, -100, 100, 300, 600].map((cp) => winPercent({ type: 'cp', value: cp }));
    // Shade's other side is Black: its moves are the even plies
    const framesOf = (cls: MoveClass) => stretches.map((w) => mascotReaction(input(['best', cls], 2, { side: 'b', whiteWin: after(w, 2) })).frame);
    expect(framesOf('best')).toEqual(['joy', 'mockery', 'displeasure', 'displeasure', 'irritation', 'sadness']);
    expect(framesOf('mistake')).toEqual(['irritation', 'irritation', 'anger', 'anger', 'disgust', 'despair']);
    expect(framesOf('brilliant')).toEqual(['elation', 'elation', 'elation', 'elation', 'rage', 'rage']);
    const linesOf = (cls: MoveClass) => stretches.map((w) => mascotReaction(input(['best', cls], 2, { side: 'b', whiteWin: after(w, 2) })).line);
    expect(linesOf('only')).toEqual(['behind', 'behind', 'level', 'level', 'ahead', 'ahead'].map((g) => `mascot.rival.only.${g}.1`));
    expect(linesOf('blunder').slice(2)).toEqual(['blunder.level', 'blunder.level', 'weak.ahead', 'weak.ahead'].map((g) => `mascot.rival.${g}.1`));
  });

  it("keeps the mate's and the queen's lines whatever the evaluation", () => {
    expect(mascotReaction(input(['best'], 1, { side: 'b', whiteWin: after(70, 1) })).line).toBe('mascot.player.quiet.ahead.1');
    const mate: (MoveComment | null)[] = [{ checkmate: true }];
    expect(mascotReaction(input(['only'], 1, { side: 'b', comments: mate, whiteWin: after(100, 1) })).line).toBe('mascot.end.mate.win.1');
    const queen: (MoveComment | null)[] = [{ allows: { gain: { kind: 'material', piece: 'q', count: 1 }, line: ['Nxh4'], firstPly: 1 } }];
    expect(mascotReaction(input(['blunder'], 1, { side: 'b', comments: queen, whiteWin: after(10, 1) })).line).toBe('mascot.opp.blunder.queen');
    expect(mascotReaction(input(['blunder'], 1, { side: 'b', whiteWin: after(90, 1) })).line).toBe('mascot.player.blunder.1');
  });
});

describe('mascotReaction at the end of the game', () => {
  // the player is White (Shade's other side is Black); White's win-% after each move
  const evals = (...white: number[]) => [null, ...white];
  const w = (cp: number) => winPercent({ type: 'cp', value: cp });

  it('reacts to how the game ended, by the result and the evaluation of the final position', () => {
    const classes: MoveClass[] = ['best', 'best'];
    const resigned = (winner: 'w' | 'b', cp: number) =>
      mascotReaction(input(classes, 2, { side: 'b', whiteWin: evals(w(cp), w(cp)), outcome: { winner, termination: 'resignation' } }));
    expect(resigned('w', -600)).toEqual({ frame: 'shock', line: 'mascot.end.resign.win.behind.1' });
    expect(resigned('w', 100)).toEqual({ frame: 'anger', line: 'mascot.end.resign.win.level.1' });
    expect(resigned('w', 600)).toEqual({ frame: 'revulsion', line: 'mascot.end.resign.win.ahead.1' });
    expect(resigned('b', 300)).toEqual({ frame: 'elation', line: 'mascot.end.resign.lose.ahead.1' });
  });

  it('takes a draw by rule from the evaluation before its last move, and a timeout without a winner as a draw', () => {
    // the final position is scored as a draw; before it White was far behind
    const whiteWin = evals(w(-600), 50);
    const draw = (termination: 'stalemate' | 'timeout' | 'agreement') =>
      mascotReaction(input(['best', 'best'], 2, { side: 'b', whiteWin, outcome: { winner: null, termination } }));
    expect(draw('stalemate')).toEqual({ frame: 'rage', line: 'mascot.end.draw.behind.1' });
    expect(draw('timeout')).toEqual({ frame: 'indifference', line: 'mascot.end.draw.dull.1' });
    // an agreed draw counts from the final position (level here)
    expect(draw('agreement').frame).toBe('displeasure');
  });

  it('shows the ending only at the last move, and not for an unknown one', () => {
    const outcome = { winner: 'w' as const, termination: 'resignation' as const };
    expect(mascotReaction(input(['best', 'best'], 1, { side: 'b', outcome })).line).toBe('mascot.player.quiet.level.1');
    expect(mascotReaction(input(['best', 'best'], 2, { side: 'b', outcome: { winner: 'w', termination: 'other' } })).line).toBe('mascot.rival.quiet.level.1');
  });
});

describe('pokeLine', () => {
  it('cycles through the angry lines, the furious ones for a poke too many, and the puddle ones', () => {
    expect(POKE_LINES.map((_, n) => pokeLine(n, 'anger'))).toEqual(POKE_LINES);
    expect(pokeLine(POKE_LINES.length, 'anger')).toBe(POKE_LINES[0]);
    expect(pokeLine(5, 'rage')).toBe(POKE_RAGE_LINES[5 % POKE_RAGE_LINES.length]);
    expect(POKE_PUDDLE_LINES.map((_, n) => pokeLine(n, 'puddle'))).toEqual(POKE_PUDDLE_LINES);
    const all = [...POKE_LINES, ...POKE_RAGE_LINES, ...POKE_PUDDLE_LINES];
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('the puddle after despair', () => {
  const after = (white: number, plies: number) => [null, ...Array<number | null>(plies).fill(white)];
  const stretches = [-600, -300, -100, 100, 300, 600].map((cp) => winPercent({ type: 'cp', value: cp }));
  const classes: MoveClass[] = ['book', 'best', 'good', 'forced', 'excellent', 'inaccuracy', 'only', 'mistake', 'miss', 'brilliant', 'blunder'];

  it('keeps him a puddle through weak emotions and sadness, with a line of its own', () => {
    for (const cls of classes) {
      for (const ply of [1, 2]) {
        for (const w of stretches) {
          const base = input(ply === 1 ? [cls] : ['best', cls], ply, { side: 'b', whiteWin: after(w, ply) });
          const plain = mascotReaction(base);
          const lying = mascotReaction({ ...base, puddle: true });
          if (keepsPuddle(plain.frame)) {
            expect(lying.frame, `${cls} ply ${ply} ${w}`).toBe('despair');
            expect(lying.line, `${cls} ply ${ply} ${w}`).toMatch(/^mascot\.puddle\./);
            // the line exists in all three languages
            expect(I18N.split(`'${lying.line}':`).length - 1, lying.line).toBe(3);
          } else {
            expect(lying).toEqual(plain);
          }
        }
      }
    }
  });

  it('lets a medium or strong emotion get him up', () => {
    expect(keepsPuddle('displeasure')).toBe(true);
    expect(keepsPuddle('sadness')).toBe(true);
    expect(keepsPuddle('idle')).toBe(true);
    expect(keepsPuddle('anger')).toBe(false);
    expect(keepsPuddle('joy')).toBe(false);
    expect(keepsPuddle('shock')).toBe(false);
  });
});

describe('gameSeed', () => {
  it('is the same for the same game and differs between games', () => {
    expect(gameSeed(['e4', 'e5'])).toBe(gameSeed(['e4', 'e5']));
    expect(gameSeed(['e4', 'e5'])).not.toBe(gameSeed(['d4', 'd5']));
  });
});
