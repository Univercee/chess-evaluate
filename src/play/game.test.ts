import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { addMove, canMate, newGame, pgnClock, replay, TimeControl } from './game';

const blitz: TimeControl = { base: 180, inc: 2 };

/** Plays the moves, each `thinkMs` after the previous one */
function playMoves(moves: string[], tc: TimeControl | null, thinkMs: number[]) {
  let g = newGame(1, 'self', 'w', 3, tc);
  let now = 1_000_000;
  moves.forEach((san, i) => {
    now += thinkMs[i] ?? 0;
    g = addMove(g, san, now);
  });
  return { g, now };
}

describe('clock', () => {
  it('starts both sides at the base time', () => {
    expect(newGame(1, 'bot', 'b', 3, blitz).clocks).toEqual({ w: 180_000, b: 180_000 });
  });

  it("each side's first move is free; the clocks run from Black's first move", () => {
    const { g } = playMoves(['e4', 'e5'], blitz, [5000, 7000]);
    // No time charged, no increment
    expect(g.clocks).toEqual({ w: 180_000, b: 180_000 });
    expect(g.turnStart).not.toBeNull();
  });

  it('charges the thinking time and adds the increment', () => {
    const { g } = playMoves(['e4', 'e5', 'Nf3', 'Nc6'], blitz, [5000, 7000, 10_000, 4000]);
    expect(g.clocks.w).toBe(180_000 - 10_000 + 2000);
    expect(g.clocks.b).toBe(180_000 - 4000 + 2000);
    // The mover's time after each ply, for the PGN's %clk comments
    expect(g.clockAfterPly).toEqual([180_000, 180_000, 172_000, 178_000]);
  });

  it('never goes below zero before the increment', () => {
    const { g } = playMoves(['e4', 'e5', 'Nf3'], blitz, [0, 0, 500_000]);
    expect(g.clocks.w).toBe(2000);
  });

  it('without a clock only the moves change', () => {
    const { g } = playMoves(['e4', 'e5', 'Nf3'], null, [1000, 1000, 1000]);
    expect(g.moves).toEqual(['e4', 'e5', 'Nf3']);
    expect(g.clockAfterPly).toEqual([]);
    expect(g.turnStart).toBeNull();
  });
});

describe('canMate (decides a timeout: win or draw)', () => {
  it('a pawn, rook or queen can mate; a lone minor piece cannot; two minors can', () => {
    expect(canMate(new Chess('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'), 'w')).toBe(true);
    expect(canMate(new Chess('4k3/8/8/8/8/8/8/R3K3 w - - 0 1'), 'w')).toBe(true);
    expect(canMate(new Chess('4k3/8/8/8/8/8/8/2B1K3 w - - 0 1'), 'w')).toBe(false);
    expect(canMate(new Chess('4k3/8/8/8/8/8/8/1NB1K3 w - - 0 1'), 'w')).toBe(true);
    expect(canMate(new Chess('4k3/8/8/8/8/8/8/1NB1K3 w - - 0 1'), 'b')).toBe(false);
  });
});

describe('replay and pgnClock', () => {
  it('replay keeps the history (threefold repetition needs it)', () => {
    expect(replay(['e4', 'e5', 'Nf3']).history()).toEqual(['e4', 'e5', 'Nf3']);
  });

  it('formats %clk values', () => {
    expect(pgnClock(179_950)).toBe('0:02:59.9');
    expect(pgnClock(3_605_000)).toBe('1:00:05.0');
    expect(pgnClock(0)).toBe('0:00:00.0');
  });
});
