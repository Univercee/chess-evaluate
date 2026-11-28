import { describe, expect, it } from 'vitest';
import { clockAt, formatClock, parseClocks } from './clocks';
import { openingFamily, openingInfo, pgnHeader } from './opening';
import { playerColor, prepareImportedGame } from './prepareGame';
import type { ImportedGameData } from './types';

const CLOCK_PGN = `[Event "Live Chess"]
[TimeControl "180+2"]

1. e4 {[%clk 0:03:01.5]} 1... e5 {[%clk 0:02:59]} 2. Nf3 {[%clk 0:02:58.1]} 2... Nc6 {[%clk 0:02:50]} 1-0`;

const game = (overrides: Partial<ImportedGameData> = {}): ImportedGameData => ({
  platform: 'chesscom',
  pgn: CLOCK_PGN,
  white: { username: 'Hikaru', rating: 3200 },
  black: { username: 'someone', rating: 1500 },
  ...overrides,
});

describe('clocks', () => {
  const clocks = parseClocks(CLOCK_PGN)!;

  it('reads the time left after each ply and the starting time', () => {
    expect(clocks.initial).toBe(180);
    expect(clocks.afterPly).toEqual([181.5, 179, 178.1, 170]);
    expect(parseClocks('1. e4 e5')).toBeNull();
  });

  it("clockAt: each side's time at a position", () => {
    expect(clockAt(clocks, 'w', 0)).toBe(180);
    expect(clockAt(clocks, 'b', 0)).toBe(180);
    expect(clockAt(clocks, 'w', 1)).toBe(181.5);
    expect(clockAt(clocks, 'b', 1)).toBe(180);
    expect(clockAt(clocks, 'b', 2)).toBe(179);
    expect(clockAt(clocks, 'w', 4)).toBe(178.1);
  });

  it('clockAt: a game starting with Black to move', () => {
    // offset 1: index 0 is Black's move
    expect(clockAt(clocks, 'b', 1, 1)).toBe(181.5);
    expect(clockAt(clocks, 'w', 1, 1)).toBe(180);
    expect(clockAt(clocks, 'w', 2, 1)).toBe(179);
  });

  it('formatClock', () => {
    expect(formatClock(3909)).toBe('1:05:09');
    expect(formatClock(179)).toBe('2:59');
    expect(formatClock(9.5)).toBe('0:09.5');
    expect(formatClock(9)).toBe('0:09');
  });
});

describe('openings from the platforms', () => {
  it('family from Lichess and Chess.com style names', () => {
    expect(openingFamily('Sicilian Defense: Najdorf Variation')).toBe('Sicilian Defense');
    expect(openingFamily("Queen's Gambit Declined Ragozin")).toBe("Queen's Gambit");
    expect(openingFamily('Bongcloud Polish Something Else')).toBe('Bongcloud Polish Something');
  });

  it('openingInfo and pgnHeader', () => {
    expect(openingInfo(undefined, undefined)).toBeUndefined();
    expect(openingInfo(undefined, 'B90')).toEqual({ eco: 'B90', name: undefined, family: 'B90' });
    expect(pgnHeader(CLOCK_PGN, 'TimeControl')).toBe('180+2');
    expect(pgnHeader(CLOCK_PGN, 'ECO')).toBeUndefined();
  });
});

describe('prepareImportedGame', () => {
  it('finds the player case-insensitively', () => {
    expect(playerColor(game(), 'hikaru')).toBe('w');
    expect(playerColor(game(), 'SOMEONE')).toBe('b');
    expect(playerColor(game(), 'nobody')).toBeNull();
  });

  it('moves, players, perspective, clocks and outcome', () => {
    const prepared = prepareImportedGame(game({ winner: 'w', termination: 'resignation' }), 'someone');
    expect(prepared.moves).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
    expect(prepared.startFen).toBeUndefined();
    expect(prepared.perspective).toBe('b');
    expect(prepared.players.white).toMatchObject({ username: 'Hikaru', rating: 3200, platform: 'chesscom' });
    expect(prepared.clocks?.afterPly).toHaveLength(4);
    expect(prepared.outcome).toEqual({ winner: 'w', termination: 'resignation' });
    // The game starts unplayed
    expect(prepared.game.history()).toEqual([]);
  });

  it('a draw without a termination counts as agreed; an unknown result has no outcome', () => {
    expect(prepareImportedGame(game({ winner: null }), 'x').outcome).toEqual({ winner: null, termination: 'agreement' });
    expect(prepareImportedGame(game(), 'x').outcome).toBeUndefined();
  });

  it('keeps a set-up start position', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 b - - 0 1';
    const prepared = prepareImportedGame(game({ pgn: `[SetUp "1"]\n[FEN "${fen}"]\n\n1... Kd7 2. e4 *`, platform: 'local' }), 'x');
    expect(prepared.startFen).toBe(fen);
    expect(prepared.moves).toEqual(['Kd7', 'e4']);
    expect(prepared.game.fen()).toBe(fen);
    // Local games don't link players to a platform
    expect(prepared.players.white.platform).toBeUndefined();
  });

  it('throws on an unreadable PGN', () => {
    expect(() => prepareImportedGame(game({ pgn: '1. e4 e5 2. Qxf7??? zz' }), 'x')).toThrow();
  });
});
