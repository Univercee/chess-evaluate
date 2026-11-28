import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { getGameResult } from './gameResult';
import { outcomeFromResult, terminationFromHeader } from './outcome';
import { colorAt, moveNumberLabel, startInfo } from './startPosition';

/** A game replayed move by move, so it has the history threefold repetition needs */
function play(moves: string[], fen?: string) {
  const chess = new Chess(fen);
  for (const move of moves) chess.move(move);
  return chess;
}

describe('getGameResult', () => {
  it('checkmate: the side to move lost', () => {
    expect(getGameResult(play(['f3', 'e5', 'g4', 'Qh4#']))).toEqual({ score: '0-1', message: 'result.blackWins' });
    expect(getGameResult(play(['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#']))?.score).toBe('1-0');
  });

  it('draws: stalemate, insufficient material, fifty moves', () => {
    expect(getGameResult(new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'))?.message).toBe('result.stalemate');
    expect(getGameResult(new Chess('8/8/4k3/8/8/2K5/8/8 w - - 0 1'))?.message).toBe('result.insufficient');
    expect(getGameResult(new Chess('8/8/4k3/8/8/2KR4/8/8 w - - 100 80'))?.message).toBe('result.fiftyMoves');
  });

  it('threefold repetition needs the move history', () => {
    const shuffle = ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8'];
    const replayed = play(shuffle);
    expect(getGameResult(replayed)?.message).toBe('result.threefold');
    // The same position from a FEN has no history: no repetition
    expect(getGameResult(new Chess(replayed.fen()))).toBeNull();
  });

  it('is null while the game goes on', () => {
    expect(getGameResult(play(['e4']))).toBeNull();
  });
});

describe('outcome', () => {
  it('from a finished position', () => {
    expect(outcomeFromResult({ score: '1-0', message: 'result.whiteWins' })).toEqual({ winner: 'w', termination: 'checkmate' });
    expect(outcomeFromResult({ score: '1/2-1/2', message: 'result.threefold' })).toEqual({ winner: null, termination: 'repetition' });
  });

  it("from a PGN Termination header, in the sites' different wordings", () => {
    expect(terminationFromHeader('Hikaru won on time')).toBe('timeout');
    expect(terminationFromHeader('Time forfeit')).toBe('timeout');
    expect(terminationFromHeader('someone won by resignation')).toBe('resignation');
    expect(terminationFromHeader('Hikaru won by checkmate')).toBe('checkmate');
    expect(terminationFromHeader('Game drawn by agreement')).toBe('agreement');
    expect(terminationFromHeader('Game drawn by 50-move rule')).toBe('fiftyMoves');
    expect(terminationFromHeader('Normal')).toBeUndefined();
    expect(terminationFromHeader(undefined)).toBeUndefined();
  });
});

describe('start position', () => {
  it('standard start: White first, move 1', () => {
    const start = startInfo();
    expect(start).toEqual({ offset: 0, firstMoveNumber: 1 });
    expect(colorAt(0, start)).toBe('w');
    expect(moveNumberLabel(0, start)).toBe('1.');
    expect(moveNumberLabel(1, start)).toBe('1...');
    expect(moveNumberLabel(2, start)).toBe('2.');
  });

  it('a set-up position with Black to move at move 23', () => {
    const start = startInfo('4k3/8/8/8/8/8/4P3/4K3 b - - 0 23');
    expect(start).toEqual({ offset: 1, firstMoveNumber: 23 });
    expect(colorAt(0, start)).toBe('b');
    expect(colorAt(1, start)).toBe('w');
    expect(moveNumberLabel(0, start)).toBe('23...');
    expect(moveNumberLabel(1, start)).toBe('24.');
  });
});
