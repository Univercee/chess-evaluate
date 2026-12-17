import { describe, expect, it } from 'vitest';
import { canDragPiece, captureTargets, nextTap, tapTargets } from './tapMove';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
// White to move: e4 pawn can take d5, the queen on h5 can take f7
const CAPTURES = 'rnbqkbnr/ppp2ppp/8/3pp2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 0 3';
// White pawn on b7 can promote on b8, a8 (capture) or c8 (capture)
const PROMOTION = 'r1n1k3/1P6/8/8/8/8/8/4K3 w - - 0 1';

describe('tapTargets', () => {
  it("lists a piece's targets for the side to move only", () => {
    expect(tapTargets(START, 'g1').sort()).toEqual(['f3', 'h3']);
    expect(tapTargets(START, 'e7')).toEqual([]);
    expect(tapTargets(START, 'e4')).toEqual([]);
  });

  it('a promotion square appears once', () => {
    expect(tapTargets(PROMOTION, 'b7').sort()).toEqual(['a8', 'b8', 'c8']);
  });

  it('marks captures', () => {
    expect([...captureTargets(CAPTURES, 'e4', tapTargets(CAPTURES, 'e4'))]).toEqual(['d5']);
    expect(captureTargets(CAPTURES, 'h5', tapTargets(CAPTURES, 'h5')).has('f7')).toBe(true);
  });
});

describe('nextTap', () => {
  it('select, then move to a target', () => {
    const first = nextTap(START, null, 'e2');
    expect(first).toEqual({ selected: 'e2' });
    expect(nextTap(START, first.selected, 'e4')).toEqual({ selected: null, move: { from: 'e2', to: 'e4' } });
  });

  it('another own piece switches the selection; the same one or an empty square clears it', () => {
    expect(nextTap(START, 'e2', 'g1')).toEqual({ selected: 'g1' });
    expect(nextTap(START, 'e2', 'e2')).toEqual({ selected: null });
    expect(nextTap(START, 'e2', 'e5')).toEqual({ selected: null });
  });

  it("the opponent's pieces and pieces without moves are not selected", () => {
    expect(nextTap(START, null, 'e7')).toEqual({ selected: null });
    expect(nextTap(START, null, 'a1')).toEqual({ selected: null });
  });
});

describe('mergeSquareStyles', () => {
  it('stacks backgrounds, the later layer on top, and keeps squares of either layer', async () => {
    const { mergeSquareStyles } = await import('./useTapToMove');
    const merged = mergeSquareStyles({ e4: { background: '#4fb35a80' }, e2: { background: '#4fb35a80' } }, { e4: { background: 'radial-gradient(x)' }, d5: { background: 'radial-gradient(y)' } });
    expect(merged).toEqual({
      e4: { background: 'radial-gradient(x), #4fb35a80' },
      e2: { background: '#4fb35a80' },
      d5: { background: 'radial-gradient(y)' },
    });
  });
});

describe('canDragPiece', () => {
  it("only the side to move's pieces", () => {
    expect(canDragPiece(START, 'wN')).toBe(true);
    expect(canDragPiece(START, 'bP')).toBe(false);
    expect(canDragPiece(CAPTURES.replace(' w ', ' b '), 'bP')).toBe(true);
    expect(canDragPiece(CAPTURES.replace(' w ', ' b '), 'wQ')).toBe(false);
  });
});
