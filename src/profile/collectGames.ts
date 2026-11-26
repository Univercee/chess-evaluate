import { Archive, GameSource, ImportedGameData, RateLimitError } from '../importers/types';

export interface CollectProgress {
  monthsDone: number;
  monthsTotal: number;
  games: number;
  /** Waiting out the platform's rate limit */
  isRateLimited: boolean;
}

export interface CollectedGames {
  /** Canonical username (as the platform spells it) */
  username: string;
  /** Newest first */
  games: ImportedGameData[];
}

/** Lichess asks to wait a full minute after a 429 */
const RATE_LIMIT_WAIT_MS = 60_000;

// Games per finished month, so collecting again or with a longer period only fetches new months.
// The current month can still get games, so it is always fetched again.
const monthCache = new Map<string, ImportedGameData[]>();

const monthKey = (source: GameSource, username: string, archive: Archive) =>
  `${source.platform}|${username.toLowerCase()}|${archive.year}-${archive.month}`;

function isCurrentMonth(archive: Archive) {
  const now = new Date();
  // Lichess months are UTC; a day of overlap at the month boundary just means one extra fetch
  return archive.year === now.getUTCFullYear() && archive.month === now.getUTCMonth() + 1;
}

/** Whether an archive month falls within the last `months` calendar months (current included) */
function isWithin(archive: Archive, months: number) {
  const now = new Date();
  const index = (date: { year: number; month: number }) => date.year * 12 + date.month;
  return index({ year: now.getFullYear(), month: now.getMonth() + 1 }) - index(archive) < months;
}

function abortable(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    });
  });
}

/**
 * All of a player's games from the last `months` months (counted back from now, not calendar
 * months): every page of every month that overlaps the period.
 * Rate limits are waited out; `signal` stops the collection (rejects with an AbortError).
 */
export async function collectGames(
  source: GameSource,
  username: string,
  months: number,
  { onProgress, signal }: { onProgress?: (progress: CollectProgress) => void; signal?: AbortSignal } = {}
): Promise<CollectedGames> {
  const withRetry = async <T>(request: () => Promise<T>, progress: CollectProgress): Promise<T> => {
    for (;;) {
      signal?.throwIfAborted();
      try {
        return await request();
      } catch (err) {
        if (!(err instanceof RateLimitError)) throw err;
        onProgress?.({ ...progress, isRateLimited: true });
        await abortable(RATE_LIMIT_WAIT_MS, signal);
        onProgress?.({ ...progress, isRateLimited: false });
      }
    }
  };

  const progress: CollectProgress = { monthsDone: 0, monthsTotal: 0, games: 0, isRateLimited: false };
  const { username: owner, archives } = await withRetry(() => source.fetchArchives(username), progress);
  // The months overlapping the period: it starts inside the month `months` months ago
  const selected = archives.filter((archive) => isWithin(archive, months + 1));
  const since = new Date();
  since.setMonth(since.getMonth() - months);
  progress.monthsTotal = selected.length;
  onProgress?.({ ...progress });

  const games: ImportedGameData[] = [];
  for (const archive of selected) {
    const key = monthKey(source, owner, archive);
    let monthGames = isCurrentMonth(archive) ? undefined : monthCache.get(key);
    if (!monthGames) {
      monthGames = [];
      let cursor: number | undefined;
      do {
        const page = await withRetry(() => source.fetchGames(owner, archive, cursor), {
          ...progress,
          games: games.length + monthGames!.length,
        });
        monthGames.push(...page.games);
        cursor = page.cursor;
        onProgress?.({ ...progress, games: games.length + monthGames.length });
      } while (cursor !== undefined);
      monthCache.set(key, monthGames);
    }
    games.push(...monthGames);
    progress.monthsDone++;
    progress.games = games.length;
    onProgress?.({ ...progress });
  }

  const inPeriod = games.filter((game) => (game.endTime ?? 0) >= since.getTime());
  inPeriod.sort((a, b) => (b.endTime ?? 0) - (a.endTime ?? 0));
  return { username: owner, games: inPeriod };
}
