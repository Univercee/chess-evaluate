import type { Archive, GamesPage, ImportedGameData } from './types';

/**
 * The importer's per-month cache of a player's games. A finished game never changes, so a month that
 * is over is fetched once; the newest months still grow (a game just played), so their cached list is
 * shown at once and checked for new games again after `REFRESH_MS`.
 */

/** A month's games as loaded so far, the cursor of its next (older) page, and when it was checked */
export interface CachedMonth extends GamesPage {
  at: number;
}

/** How long the games of a month that may still grow are trusted before they are checked again */
export const REFRESH_MS = 15_000;

const monthIndex = (archive: Archive) => archive.year * 12 + archive.month - 1;

/**
 * Whether new games can still appear in a month: the current local month and the one before it
 * (a platform's archive month may follow another time zone, and a daily game is filed by its end)
 */
export function isOpenMonth(archive: Archive, now = Date.now()): boolean {
  const date = new Date(now);
  return monthIndex(archive) >= date.getFullYear() * 12 + date.getMonth() - 1;
}

/** Whether a cached month must be checked for new games before it is used */
export function isStale(archive: Archive, cached: CachedMonth | undefined, now = Date.now()): boolean {
  return !cached || (isOpenMonth(archive, now) && now - cached.at >= REFRESH_MS);
}

/** A game's identity across fetches: a finished game's PGN doesn't change */
const gameKey = (game: ImportedGameData) => game.pgn;

/**
 * A month's newest page, fetched again, merged with what was cached. A complete month (no cursor),
 * a page with no game in common with the cache (more new games than a page: the gap can't be told)
 * or no cache at all → the page alone. Otherwise the page's new games go on top of the cached ones,
 * which keep their cursor, so older pages loaded before stay loaded. A game already cached keeps its
 * object either way: the list marks the loaded game by identity.
 */
export function mergeNewestPage(cached: GamesPage | undefined, page: GamesPage): GamesPage {
  if (!cached) return page;
  // A full page with no game kept (all variants, say): nothing to tell the gap from, the cache stays
  if (page.games.length === 0 && page.cursor !== undefined) return cached;
  const known = new Map(cached.games.map((game) => [gameKey(game), game]));
  const games = page.games.map((game) => known.get(gameKey(game)) ?? game);
  if (page.cursor === undefined) return { games };
  const fresh = games.filter((game) => !known.has(gameKey(game)));
  if (fresh.length === games.length) return { games, cursor: page.cursor };
  return { games: [...fresh, ...cached.games], cursor: cached.cursor };
}
