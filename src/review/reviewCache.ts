import type { GameReview } from './useGameReview';

/**
 * Finished reviews per engine and game, kept in memory and in localStorage, so reopening a game
 * (also after a page reload) doesn't re-analyze it. The newest MAX_ENTRIES are kept.
 *
 * Bump CACHE_VERSION whenever the review's results or their format change (classification rules,
 * search settings, new fields): stored reviews from other versions are ignored.
 */
const CACHE_VERSION = 12;
const STORAGE_KEY = 'gameReviews';
const MAX_ENTRIES = 50;

interface StoredCache {
  version: number;
  /** Oldest first */
  entries: [key: string, review: GameReview][];
}

// Games from the standard position keep the key they had before FEN starts existed
export const cacheKeyFor = (engineUrl: string, moves: string[], startFen?: string) =>
  `${engineUrl}|${startFen ? `${startFen}|` : ''}${moves.join(' ')}`;

function load(): Map<string, GameReview> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const stored: StoredCache | null = raw ? JSON.parse(raw) : null;
    if (stored?.version === CACHE_VERSION && Array.isArray(stored.entries)) return new Map(stored.entries);
  } catch {
    // Unavailable storage or a corrupt entry: start empty
  }
  return new Map();
}

const cache = load();

function save() {
  const stored: StoredCache = { version: CACHE_VERSION, entries: [...cache.entries()] };
  // When storage is full, drop the oldest reviews until it fits
  while (stored.entries.length > 0) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
      return;
    } catch {
      stored.entries.shift();
    }
  }
}

export function getCachedReview(key: string): GameReview | undefined {
  return cache.get(key);
}

export function setCachedReview(key: string, review: GameReview) {
  // Re-insert so the newest review is last
  cache.delete(key);
  cache.set(key, review);
  while (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value!);
  save();
}
