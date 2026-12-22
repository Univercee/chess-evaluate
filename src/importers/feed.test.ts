import { describe, expect, it } from 'vitest';
import { feedMonths, feedSections, nextToLoad } from './feed';
import type { CachedMonth } from './gameCache';
import type { ImportedGameData } from './types';

const game = (id: string): ImportedGameData => ({ platform: 'lichess', pgn: `[Site "${id}"]`, white: {}, black: {} });
const DEC = { year: 2026, month: 12 };
const NOV = { year: 2026, month: 11 };
const OCT = { year: 2026, month: 10 };
const ARCHIVES = [DEC, NOV, OCT];
const months = (entries: [string, Partial<CachedMonth>][]) =>
  new Map(entries.map(([key, month]) => [key, { games: [], at: 0, ...month }]));

describe('feed', () => {
  it('holds the months from the newest down to the oldest one loaded', () => {
    expect(feedMonths(ARCHIVES, null)).toEqual([]);
    expect(feedMonths(ARCHIVES, '2026-11')).toEqual([DEC, NOV]);
    // A month list fetched again with a new month on top takes it in
    expect(feedMonths([{ year: 2027, month: 1 }, ...ARCHIVES], '2026-11')).toHaveLength(3);
    // Another player's list: nothing held
    expect(feedMonths(ARCHIVES, '2020-1')).toEqual([]);
  });

  it('leaves out the months without games', () => {
    const loaded = months([
      ['2026-12', { games: [] }],
      ['2026-11', { games: [game('a'), game('b')] }],
    ]);
    const sections = feedSections(ARCHIVES, '2026-11', loaded);
    expect(sections.map((s) => s.archive)).toEqual([NOV]);
    expect(sections[0].games).toHaveLength(2);
  });

  it('loads the older pages of the oldest month held first, then the next month, until none is left', () => {
    expect(nextToLoad(ARCHIVES, null, months([]))).toEqual({ archive: DEC });
    expect(nextToLoad(ARCHIVES, '2026-12', months([['2026-12', { games: [game('a')], cursor: 5 }]]))).toEqual({
      archive: DEC,
      cursor: 5,
    });
    expect(nextToLoad(ARCHIVES, '2026-12', months([['2026-12', { games: [game('a')] }]]))).toEqual({ archive: NOV });
    expect(nextToLoad(ARCHIVES, '2026-10', months([['2026-10', { games: [] }]]))).toBeNull();
  });
});
