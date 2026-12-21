import { describe, expect, it } from 'vitest';
import { isOpenMonth, isStale, mergeNewestPage, REFRESH_MS } from './gameCache';
import type { ImportedGameData } from './types';

const game = (id: string): ImportedGameData => ({ platform: 'lichess', pgn: `[Site "${id}"]`, white: {}, black: {} });
const ids = (games: ImportedGameData[]) => games.map((g) => g.pgn.slice(7, -2));

// 21 December 2026, noon local time
const NOW = new Date(2026, 11, 21, 12).getTime();

describe('gameCache', () => {
  it('the current month and the one before may still grow', () => {
    expect(isOpenMonth({ year: 2026, month: 12 }, NOW)).toBe(true);
    expect(isOpenMonth({ year: 2026, month: 11 }, NOW)).toBe(true);
    expect(isOpenMonth({ year: 2026, month: 10 }, NOW)).toBe(false);
    // Across the new year
    expect(isOpenMonth({ year: 2026, month: 12 }, new Date(2027, 0, 3).getTime())).toBe(true);
    expect(isOpenMonth({ year: 2026, month: 11 }, new Date(2027, 0, 3).getTime())).toBe(false);
  });

  it('a growing month is checked again after a while, a finished one never', () => {
    const cached = { games: [], at: NOW - REFRESH_MS };
    expect(isStale({ year: 2026, month: 12 }, undefined, NOW)).toBe(true);
    expect(isStale({ year: 2026, month: 12 }, cached, NOW)).toBe(true);
    expect(isStale({ year: 2026, month: 12 }, { ...cached, at: NOW - 1000 }, NOW)).toBe(false);
    expect(isStale({ year: 2026, month: 9 }, { ...cached, at: 0 }, NOW)).toBe(false);
  });

  it('new games go on top of the cached ones, which keep their older pages', () => {
    const cached = { games: ['c', 'd', 'e', 'f'].map(game), cursor: 100 };
    const page = { games: ['a', 'b', 'c', 'd'].map(game), cursor: 200 };
    const merged = mergeNewestPage(cached, page);
    expect(ids(merged.games)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    expect(merged.cursor).toBe(100);
  });

  it('a complete month, no common game or no cache: the page alone', () => {
    const cached = { games: ['c', 'd'].map(game), cursor: 100 };
    const complete = { games: ['a', 'c', 'd'].map(game) };
    expect(ids(mergeNewestPage(cached, complete).games)).toEqual(['a', 'c', 'd']);
    expect(mergeNewestPage(cached, complete).cursor).toBeUndefined();
    const gap = { games: ['a', 'b'].map(game), cursor: 200 };
    expect(mergeNewestPage(cached, gap)).toEqual(gap);
    expect(mergeNewestPage(undefined, gap)).toBe(gap);
  });

  it('a full page without a game kept (variants only) leaves the cache as it was', () => {
    const cached = { games: ['c', 'd'].map(game), cursor: 100 };
    expect(mergeNewestPage(cached, { games: [], cursor: 200 })).toBe(cached);
  });

  it('a game fetched again keeps its cached object (the loaded game stays marked)', () => {
    const cached = { games: ['b', 'c'].map(game) };
    const merged = mergeNewestPage(cached, { games: ['a', 'b', 'c'].map(game) });
    expect(merged.games[1]).toBe(cached.games[0]);
    expect(merged.games[2]).toBe(cached.games[1]);
  });
});
