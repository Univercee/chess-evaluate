import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import type { StockfishScore } from '../hooks/useStockfish';
import type { TranslationKey } from '../i18n';
import { MoveClass, PositionEval, terminalEval } from './classify';
import { CommentContext, describeMove } from './comment';
import { formatLine, moveCommentText } from './commentText';
import { startInfo } from '../startPosition';

const cp = (value: number): StockfishScore => ({ type: 'cp', value });
const mate = (value: number): StockfishScore => ({ type: 'mate', value });
const evalOf = (...lines: [string[], StockfishScore][]): PositionEval => ({
  lines: lines.map(([pv, score]) => ({ score, pv })),
});

/** The game after `sans` from the standard position: its FEN, and the last move's UCI and capture */
function after(sans: string[]) {
  const chess = new Chess();
  let last: { uci: string; to: string; captured?: string } | undefined;
  let beforeLast: typeof last;
  let previousFen: string | undefined;
  for (const san of sans) {
    previousFen = chess.fen();
    const move = chess.move(san);
    beforeLast = last;
    last = { uci: move.from + move.to + (move.promotion ?? ''), to: move.to, captured: move.captured };
  }
  return { fen: chess.fen(), last, beforeLast, previousFen };
}

/** The context of the move played after `sans` (its index is sans.length) */
function context(sans: string[], playedUci: string, before: PositionEval, afterEval: PositionEval): CommentContext {
  const game = after(sans);
  return {
    fenBefore: game.fen,
    playedUci,
    before,
    after: afterEval,
    previousMove: game.last,
    previousFen: game.previousFen,
    ownPreviousMove: game.beforeLast,
    index: sans.length,
  };
}

const SCHOLAR = ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4'];

describe('describeMove: errors', () => {
  it('names the mate a move allows', () => {
    const ctx = context(SCHOLAR, 'g8f6', evalOf([['g7g6'], cp(-20)]), evalOf([['h5f7'], mate(1)]));
    expect(describeMove(ctx, 'blunder')).toEqual({ allows: { gain: { kind: 'mate', moves: 1 }, line: ['Qxf7#'], firstPly: 6 } });
  });

  it('names the piece a move leaves to be taken, the line ending where it is won', () => {
    const ctx = context(['e4', 'e5', 'Nf3'], 'd8h4', evalOf([['b8c6'], cp(-30)]), evalOf([['f3h4', 'g8f6', 'd2d3'], cp(900)]));
    expect(describeMove(ctx, 'blunder')).toEqual({
      allows: { gain: { kind: 'material', piece: 'q', count: 1 }, line: ['Nxh4'], firstPly: 4 },
    });
  });

  it("doesn't count an exchange half-way, nor end the line before the material is won", () => {
    // 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nd4: 4.Nxd4 exd4 is even, the pawn falls only after two quiet moves
    const ctx = context(
      ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4'],
      'f3e5',
      evalOf([['f3d4', 'e5d4', 'e1g1', 'g8f6', 'f1e1', 'f8c5', 'b2b4', 'c5b4'], cp(60)]),
      evalOf([['d8g5'], cp(150)]),
    );
    // Taking on d4 wins nothing: 8.b4 Bxb4 gives the pawn back
    expect(describeMove(ctx, 'mistake')?.missed).toBeUndefined();
    const winsPawn = context(
      ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4'],
      'f3e5',
      evalOf([['f3d4', 'e5d4', 'e1g1', 'g8f6', 'e4e5', 'f6e4', 'c4d5', 'e4c5', 'd5b7'], cp(60)]),
      evalOf([['d8g5'], cp(150)]),
    );
    expect(describeMove(winsPawn, 'mistake')?.missed?.line).toEqual(['Nxd4', 'exd4', 'O-O', 'Nf6', 'e5', 'Ne4', 'Bd5', 'Nc5', 'Bxb7']);
  });

  it('counts a capture not taken back as lost, measured from before it', () => {
    // 1.e4 d5 2.exd5 and Black doesn't take back: the pawn is lost, though it was gone before the move
    const ctx = context(['e4', 'd5', 'exd5'], 'a7a6', evalOf([['d8d5'], cp(0)]), evalOf([['b1c3'], cp(120)]));
    const comment = describeMove(ctx, 'mistake');
    expect(comment?.allows?.gain).toEqual({ kind: 'material', piece: 'p', count: 1 });
    // Taking back isn't a win, so the best move (2...Qxd5) wins nothing to tell
    expect(comment?.missed).toBeUndefined();
  });

  it("names the exchange given up and the opponent's piece given for it", () => {
    const fen = '4k3/8/4p3/3n4/8/8/8/3RK3 w - - 0 1';
    const ctx: CommentContext = {
      fenBefore: fen,
      playedUci: 'd1d5',
      before: evalOf([['e1e2'], cp(-200)]),
      after: evalOf([['e6d5'], cp(400)]),
      index: 0,
    };
    expect(describeMove(ctx, 'mistake')?.allows?.gain).toEqual({ kind: 'material', piece: 'r', count: 1, for: 'n' });
  });

  it('names what the best move would have won', () => {
    // Black's queen hangs on h4 and White doesn't take it
    const ctx = context(['e4', 'e5', 'Nf3', 'Qh4'], 'b1c3', evalOf([['f3h4'], cp(900)]), evalOf([['h4e4'], cp(-50)]));
    const comment = describeMove(ctx, 'miss');
    expect(comment?.missed).toEqual({ gain: { kind: 'material', piece: 'q', count: 1 }, line: ['Nxh4'], firstPly: 4 });
    expect(comment?.allows?.gain).toEqual({ kind: 'material', piece: 'p', count: 1 });
  });

  it('names a missed mate', () => {
    const ctx = context([...SCHOLAR, 'Nf6'], 'd2d3', evalOf([['h5f7'], mate(1)]), evalOf([['f6h5'], cp(500)]));
    expect(describeMove(ctx, 'miss')?.missed).toEqual({ gain: { kind: 'mate', moves: 1 }, line: ['Qxf7#'], firstPly: 6 });
  });

  it('tells nothing concrete when the lines win nothing', () => {
    const ctx = context(['e4', 'e5'], 'a2a3', evalOf([['g1f3'], cp(40)]), evalOf([['g8f6'], cp(10)]));
    expect(describeMove(ctx, 'inaccuracy')).toBeNull();
  });
});

describe('describeMove: good moves', () => {
  it('marks a checkmate', () => {
    const before = after([...SCHOLAR, 'Nf6']).fen;
    const chess = new Chess(before);
    chess.move('Qxf7#');
    const ctx = context([...SCHOLAR, 'Nf6'], 'h5f7', evalOf([['h5f7'], mate(1)]), terminalEval(chess.fen())!);
    expect(describeMove(ctx, 'best')).toEqual({ checkmate: true });
  });

  it('names the material its own line wins', () => {
    const ctx = context(['e4', 'e5', 'Nf3', 'Qh4'], 'f3h4', evalOf([['f3h4', 'g8f6'], cp(900)]), evalOf([['g8f6'], cp(-900)]));
    expect(describeMove(ctx, 'best')?.gets).toEqual({
      gain: { kind: 'material', piece: 'q', count: 1 },
      line: ['Nxh4'],
      firstPly: 4,
    });
  });

  it("doesn't count a piece taken back in a finished exchange as lost by the next move", () => {
    // 4.Qxd6 Bxd6: the queens are traded; 5.Nc3 loses nothing, though Black's last move took a queen
    const trade = ['d4', 'e5', 'dxe5', 'd6', 'exd6', 'Qxd6', 'Qxd6', 'Bxd6'];
    const ctx = context(trade, 'b1c3', evalOf([['g1f3'], cp(0)]), evalOf([['g8f6', 'g1f3'], cp(0)]));
    expect(describeMove(ctx, 'mistake')?.allows).toBeUndefined();
  });

  it("doesn't call taking back a win", () => {
    const ctx = context(['e4', 'd5', 'exd5'], 'd8d5', evalOf([['d8d5', 'b1c3'], cp(0)]), evalOf([['b1c3'], cp(0)]));
    expect(describeMove(ctx, 'best')).toBeNull();
  });

  it('names the piece a brilliant move sacrifices', () => {
    // 1.e4 e5 2.Nf3 Nc6 3.Ng5: the knight can be taken by the queen
    const ctx = context(['e4', 'e5', 'Nf3', 'Nc6'], 'f3g5', evalOf([['f3g5'], cp(-40)]), evalOf([['h7h6'], cp(40)]));
    expect(describeMove(ctx, 'brilliant')?.sacrificed).toBe('n');
  });
});

/** Russian test strings: the language that declines piece names */
const RU: Partial<Record<TranslationKey, string>> = {
  'comment.allowsMate': 'Позволяет мат в {moves}: {line}.',
  'comment.loses': 'Теряет {material}: {line}.',
  'comment.missedMaterial': 'Ход {best} выигрывал {material}: {line}.',
  'comment.wins': 'Выигрывает {material}: {line}.',
  'comment.sacrifice': 'Жертва {piece}, и она корректна.',
  'comment.good': 'Ход {best} был сильнее.',
  'comment.acc.p': 'пешку',
  'comment.acc.n': 'коня',
  'comment.acc.r': 'ладью',
  'comment.acc.q': 'ферзя',
  'comment.gen.n': 'коня',
  'comment.exchange': 'качество',
  'comment.materialFor': '{piece} за {for}',
  'comment.pawns.few': '{n} пешки',
  'comment.pawns.many': '{n} пешек',
  'comment.moves.one': '{n} ход',
  'comment.moves.few': '{n} хода',
};
const ru = (key: TranslationKey) => RU[key] ?? `<${key}>`;
const START = startInfo();

const text = (moveClass: MoveClass, comment: Parameters<typeof moveCommentText>[0]['comment'], extra = {}) =>
  moveCommentText({ moveClass, comment, start: START, ...extra }, ru, 'ru-RU');

describe('moveCommentText', () => {
  it('writes an error with what it allows', () => {
    const comment = { allows: { gain: { kind: 'mate' as const, moves: 1 }, line: ['Qxf7#'], firstPly: 6 } };
    expect(text('blunder', comment)).toBe('Позволяет мат в 1 ход: 4.Qxf7#.');
  });

  it('puts the missed chance first for a miss', () => {
    const comment = {
      allows: { gain: { kind: 'material' as const, piece: 'p' as const, count: 1 }, line: ['Qxe4+'], firstPly: 5 },
      missed: { gain: { kind: 'material' as const, piece: 'q' as const, count: 1 }, line: ['Nxh4'], firstPly: 4 },
    };
    expect(text('miss', comment, { bestSan: 'Nxh4' })).toBe('Ход Nxh4 выигрывал ферзя: 3.Nxh4. Теряет пешку: 3...Qxe4+.');
  });

  it('declines piece names and counts', () => {
    const exchange = { gain: { kind: 'material' as const, piece: 'r' as const, count: 1, for: 'n' as const }, line: ['exd5'], firstPly: 1 };
    expect(text('mistake', { allows: exchange })).toBe('Теряет качество: 1...exd5.');
    const queenForRook = { gain: { kind: 'material' as const, piece: 'q' as const, count: 1, for: 'r' as const }, line: ['Rxd8'], firstPly: 0 };
    expect(text('best', { gets: queenForRook })).toBe('Выигрывает ферзя за ладью: 1.Rxd8.');
    const pawns = (count: number) => ({ gets: { gain: { kind: 'material' as const, piece: 'p' as const, count }, line: ['exd5'], firstPly: 0 } });
    expect(text('best', pawns(2))).toBe('Выигрывает 2 пешки: 1.exd5.');
    expect(text('best', pawns(5))).toBe('Выигрывает 5 пешек: 1.exd5.');
  });

  it("writes a sacrifice and the stronger move, and leaves what Shade's line says to him", () => {
    expect(text('brilliant', { sacrificed: 'n' })).toBe('Жертва коня, и она корректна.');
    expect(text('good', null, { bestSan: 'Nf3' })).toBe('Ход Nf3 был сильнее.');
    expect(text('best', { checkmate: true })).toBe('');
    expect(text('best', null)).toBe('');
    expect(text('only', null)).toBe('');
    expect(text('miss', null)).toBe('');
  });

  it('numbers a line from where it starts, skipping the middle of a long one', () => {
    expect(formatLine({ gain: { kind: 'mate', moves: 2 }, line: ['Bxf7+', 'Kxf7', 'Ng5+', 'Ke7'], firstPly: 5 }, START)).toBe('3...Bxf7+ 4.Kxf7 Ng5+ 5.Ke7');
    const long = { gain: { kind: 'promotion' as const }, line: ['a', 'b', 'c', 'd', 'e', 'f', 'g'], firstPly: 0 };
    expect(formatLine(long, START)).toBe('1.a b … 4.g');
    // A game from a set-up position with Black to move
    expect(formatLine({ ...long, line: ['a', 'b'] }, startInfo('8/8/8/8/8/8/8/k6K b - - 0 40'))).toBe('40...a 41.b');
  });
});
