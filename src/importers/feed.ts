import type { CachedMonth } from './gameCache';
import type { Archive, ImportedGameData } from './types';

/**
 * The importer's game list: one list of a player's games, newest first, loaded month by month (the
 * platforms serve games per month) and shown with the month's name over its games. It holds the
 * months from the newest down to the oldest one loaded (`until`, a month key); a month list fetched
 * again with a new month on top takes it in as well. Months without games are left out.
 */

export const archiveKey = (archive: Archive) => `${archive.year}-${archive.month}`;

/** The months the list holds: from the newest down to `until` (none while nothing is loaded) */
export function feedMonths(archives: Archive[], until: string | null): Archive[] {
  if (until === null) return [];
  const last = archives.findIndex((archive) => archiveKey(archive) === until);
  return last < 0 ? [] : archives.slice(0, last + 1);
}

/** The list's sections: each month held with its games, months without any left out */
export function feedSections(
  archives: Archive[],
  until: string | null,
  months: ReadonlyMap<string, CachedMonth>
): { archive: Archive; games: ImportedGameData[] }[] {
  return feedMonths(archives, until).flatMap((archive) => {
    const games = months.get(archiveKey(archive))?.games ?? [];
    return games.length > 0 ? [{ archive, games }] : [];
  });
}

/**
 * What "Load more" loads next: the oldest month held, when it has older pages (its cursor), else the
 * month after it; null when every month is loaded
 */
export function nextToLoad(
  archives: Archive[],
  until: string | null,
  months: ReadonlyMap<string, CachedMonth>
): { archive: Archive; cursor?: number } | null {
  const held = feedMonths(archives, until);
  const last = held[held.length - 1];
  const cursor = last && months.get(archiveKey(last))?.cursor;
  if (last && cursor !== undefined) return { archive: last, cursor };
  const next = archives[held.length];
  return next ? { archive: next } : null;
}
