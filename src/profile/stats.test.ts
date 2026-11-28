import { describe, expect, it } from 'vitest';
import type { ImportedGameData } from '../importers/types';
import { computeStats, PlayerGame, toPlayerGames } from './stats';

const DAY = 24 * 60 * 60 * 1000;
let clock = Date.now() - 30 * DAY;

/** A game of "me" as `color`; each new one ends a day after the previous */
function game(color: 'w' | 'b', winner: 'w' | 'b' | null | undefined, extra: Partial<ImportedGameData> = {}): ImportedGameData {
  clock += DAY;
  const me = { username: 'Me', rating: 1500 };
  const them = { username: 'Them', rating: 1500 };
  return {
    platform: 'lichess',
    pgn: '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *',
    white: color === 'w' ? me : them,
    black: color === 'w' ? them : me,
    timeClass: 'blitz',
    endTime: clock,
    winner,
    ...extra,
  };
}

describe('toPlayerGames', () => {
  it("turns games into the player's side, case-insensitively, dropping unknown results", () => {
    const games = toPlayerGames([game('w', 'w'), game('b', 'w'), game('w', null), game('w', undefined)], 'me', null);
    expect(games.map((g) => [g.color, g.outcome])).toEqual([
      ['w', 'win'],
      ['b', 'loss'],
      ['w', 'draw'],
    ]);
    expect(games[0].opponentName).toBe('Them');
  });

  it('skips games the player is not in', () => {
    expect(toPlayerGames([game('w', 'w')], 'stranger', null)).toEqual([]);
  });

  it('counts full moves from clock comments, otherwise from move numbers', () => {
    const [byNumbers, byClocks] = toPlayerGames(
      [game('w', 'w'), game('w', 'w', { pgn: '1. e4 {[%clk 0:03:00]} 1... e5 {[%clk 0:03:00]} 2. Nf3 {[%clk 0:02:59]}' })],
      'me',
      null
    );
    expect(byNumbers.moves).toBe(3);
    expect(byClocks.moves).toBe(2);
  });

  it("falls back to the platform's opening name", () => {
    const [g] = toPlayerGames([game('w', 'w', { opening: { name: 'Ruy Lopez', family: 'Ruy Lopez' } })], 'me', null);
    expect(g.opening?.family).toBe('Ruy Lopez');
  });
});

describe('computeStats', () => {
  const rated = (color: 'w' | 'b', winner: 'w' | 'b' | null, myRating: number, theirRating: number, timeClass = 'blitz') => {
    const g = game(color, winner, { timeClass });
    (color === 'w' ? g.white : g.black).rating = myRating;
    (color === 'w' ? g.black : g.white).rating = theirRating;
    return g;
  };
  const games: PlayerGame[] = toPlayerGames(
    [
      rated('w', 'w', 1500, 1300), // win vs weaker
      rated('b', 'b', 1510, 1520), // win vs equal
      rated('w', 'w', 1520, 1700), // win vs stronger
      rated('b', 'w', 1530, 1500), // loss vs equal
      rated('w', null, 1525, 1520), // draw
      rated('w', 'b', 1600, 1500, 'rapid'), // rapid loss
    ],
    'me',
    null
  );
  const stats = computeStats(games, 1, null);

  it('records overall and per color', () => {
    expect(stats.overall).toMatchObject({ win: 3, draw: 1, loss: 2, total: 6 });
    expect(stats.overall.score).toBeCloseTo((3.5 / 6) * 100, 5);
    expect(stats.white).toMatchObject({ win: 2, draw: 1, loss: 1 });
    expect(stats.black).toMatchObject({ win: 1, loss: 1 });
  });

  it('per time class, most played first, with the rating change', () => {
    expect(stats.byTimeClass.map((t) => t.timeClass)).toEqual(['blitz', 'rapid']);
    expect(stats.byTimeClass[0].rating).toBe(1525);
    expect(stats.byTimeClass[0].ratingChange).toBe(25);
    // The rating chart follows the most played class
    expect(stats.rating?.timeClass).toBe('blitz');
  });

  it('results against weaker, equal and stronger opponents (±100)', () => {
    expect(stats.opponents.weaker.total).toBe(2);
    expect(stats.opponents.equal.total).toBe(3);
    expect(stats.opponents.stronger).toMatchObject({ win: 1, total: 1 });
    expect(stats.opponents.bestWin?.opponentRating).toBe(1700);
  });

  it('streaks, oldest to newest', () => {
    expect(stats.streaks.longestWin).toBe(3);
    expect(stats.streaks.longestLoss).toBe(1);
    expect(stats.streaks.current).toEqual({ outcome: 'loss', length: 1 });
  });

  it('weekly activity for short periods, monthly beyond 3 months', () => {
    expect(stats.activityUnit).toBe('week');
    expect(stats.activity.reduce((sum, a) => sum + a.games, 0)).toBe(6);
    expect(computeStats(games, 6, null).activityUnit).toBe('month');
  });
});
