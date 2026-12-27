import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameReview } from './useGameReview';

/** A localStorage stand-in; `limit` makes setItem throw past that many characters (storage full) */
function fakeStorage(initial: Record<string, string> = {}, limit = Infinity) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (value.length > limit) throw new Error('QuotaExceededError');
      data.set(key, value);
    },
    removeItem: (key: string) => void data.delete(key),
  };
}

const review = (n: number) => ({ id: n }) as unknown as GameReview;

// The cache reads localStorage once, when the module loads: re-import it for each storage
async function loadCache(storage: ReturnType<typeof fakeStorage>) {
  vi.stubGlobal('localStorage', storage);
  vi.resetModules();
  return import('./reviewCache');
}

beforeEach(() => {
  vi.unstubAllGlobals();
  // The review server isn't there: its version stays unknown
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
});
afterEach(() => vi.unstubAllGlobals());

describe('reviewCache', () => {
  it('keys by engine, start position and moves; the standard start keeps the old key', async () => {
    const { cacheKeyFor } = await loadCache(fakeStorage());
    expect(cacheKeyFor('sf19', ['e4', 'e5'])).toBe('sf19|e4 e5');
    expect(cacheKeyFor('sf19', ['e4', 'e5'], 'FEN')).toBe('sf19|FEN|e4 e5');
    expect(cacheKeyFor('legacy', ['e4', 'e5'])).not.toBe(cacheKeyFor('sf19', ['e4', 'e5']));
  });

  it('keeps reviews across a reload', async () => {
    const storage = fakeStorage();
    (await loadCache(storage)).setCachedReview('a', review(1));
    expect((await loadCache(storage)).getCachedReview('a')).toEqual(review(1));
  });

  it('ignores reviews stored by another cache version', async () => {
    const storage = fakeStorage({ gameReviews: JSON.stringify({ version: -1, entries: [['a', review(1)]] }) });
    expect((await loadCache(storage)).getCachedReview('a')).toBeUndefined();
  });

  it('keeps the newest 50', async () => {
    const cache = await loadCache(fakeStorage());
    for (let i = 0; i < 52; i++) cache.setCachedReview(`k${i}`, review(i));
    expect(cache.getCachedReview('k0')).toBeUndefined();
    expect(cache.getCachedReview('k1')).toBeUndefined();
    expect(cache.getCachedReview('k2')).toEqual(review(2));
    expect(cache.getCachedReview('k51')).toEqual(review(51));
  });

  it('drops the oldest stored reviews when storage is full', async () => {
    // Room for about three of the five entries
    const storage = fakeStorage({}, 90);
    const cache = await loadCache(storage);
    for (let i = 0; i < 5; i++) cache.setCachedReview(`key${i}`, review(i));
    const stored = JSON.parse(storage.data.get('gameReviews')!);
    const keys = stored.entries.map(([key]: [string]) => key);
    expect(keys.length).toBeLessThan(5);
    expect(keys.at(-1)).toBe('key4');
  });

  it("drops the reviews made with other rules than the server's", async () => {
    const { setCachedReview, getCachedReview, dropReviewsNotOf } = await loadCache(fakeStorage());
    setCachedReview('old', { version: 1 } as GameReview);
    setCachedReview('new', { version: 2 } as GameReview);
    dropReviewsNotOf(2);
    expect(getCachedReview('old')).toBeUndefined();
    expect(getCachedReview('new')).toEqual({ version: 2 });
  });
});
