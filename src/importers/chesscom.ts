import { Archive, GameSource, ImportedGameData, RateLimitError, Termination, UserNotFoundError } from './types';
import { openingInfo, pgnHeader } from './opening';
import { REFRESH_MS } from './gameCache';

const API = 'https://api.chess.com/pub/player';

/**
 * GET a Chess.com public API endpoint as JSON.
 *
 * Deliberately a plain fetch with no custom headers, so it stays a CORS "simple request".
 * The API's preflight only allows the `Origin` header: any other header (e.g. the
 * `User-Agent` the chess-web-api package used to set, which Safari/iOS and Firefox actually
 * send while Chrome drops it) makes the browser block the request.
 *
 * `fresh`: data that may have changed (the month list, a month still growing). The API's responses
 * carry a Cache-Control max-age, and the browser would answer from its own cache for that long, so a
 * game just played was missing; `no-cache` makes it revalidate with the server instead (the
 * conditional headers it adds are its own, not the page's, so the request stays simple).
 */
async function getJson(url: string, fresh = false) {
  const response = await fetch(url, fresh ? { cache: 'no-cache' } : undefined);
  if (response.status === 404) throw new UserNotFoundError();
  if (response.status === 429) throw new RateLimitError();
  if (!response.ok) throw new Error(`Chess.com: HTTP ${response.status}`);
  return response.json();
}

const monthKey = (archive: Archive) => `${archive.year}-${String(archive.month).padStart(2, '0')}`;
const monthIndex = (archive: Archive) => archive.year * 12 + archive.month - 1;
const shiftMonth = (archive: Archive, by: number): Archive => {
  const index = monthIndex(archive) + by;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
};
/** The month of a moment in the visitor's time zone */
export const localMonth = (ms: number): Archive => {
  const date = new Date(ms);
  return { year: date.getFullYear(), month: date.getMonth() + 1 };
};

/** Per player (lower case): the platform's archive months, and the local months listed to the visitor */
const players = new Map<string, { api: Set<string>; listed: Set<string> }>();
/** A platform archive month, fetched once; the last two again once stale (they may still grow) */
const fetched = new Map<string, { at: number; games: ImportedGameData[] }>();

async function fetchArchiveMonth(username: string, archive: Archive): Promise<ImportedGameData[]> {
  const key = `${username.toLowerCase()}/${monthKey(archive)}`;
  const cached = fetched.get(key);
  const isFinished = monthIndex(archive) < monthIndex(localMonth(Date.now())) - 1;
  if (cached && (isFinished || Date.now() - cached.at < REFRESH_MS)) return cached.games;
  const month = String(archive.month).padStart(2, '0');
  const data = await getJson(`${API}/${encodeURIComponent(username.toLowerCase())}/games/${archive.year}/${month}`, !isFinished);
  const games: ImportedGameData[] = (data.games || [])
    // Chess960 and other variants can't be replayed from the standard starting position
    .filter((game: any) => game.pgn && (game.rules === undefined || game.rules === 'chess'))
    .map((game: any) => ({
      platform: 'chesscom',
      pgn: game.pgn,
      white: { username: game.white?.username, rating: game.white?.rating },
      black: { username: game.black?.username, rating: game.black?.rating },
      timeClass: game.time_class,
      endTime: game.end_time ? game.end_time * 1000 : undefined,
      ...gameResult(game.white?.result, game.black?.result),
      opening: openingInfo(openingName(pgnHeader(game.pgn, 'ECOUrl')), pgnHeader(game.pgn, 'ECO')),
      timeControl: game.time_control,
    }));
  fetched.set(key, { at: Date.now(), games });
  return games;
}

/**
 * Chess.com public API: player archives are months, each fetched whole
 * https://www.chess.com/news/view/published-data-api
 *
 * The platform's archive months don't follow the visitor's time zone (a game on 1 December at
 * 01:00 in Moscow is in the November archive), so the months shown are local: a month's games are
 * taken from its archive and both neighbours, by each game's local end date. The current month is
 * listed when last month's archive already has games ending in it. A game whose local month isn't
 * listed stays in its archive's month, so none is lost.
 */
export const chessComSource: GameSource = {
  platform: 'chesscom',
  label: 'Chess.com',
  async fetchArchives(username) {
    // A new month's archive appears in the list
    const data = await getJson(`${API}/${encodeURIComponent(username.toLowerCase())}/games/archives`, true);
    const archiveUrls: string[] = data.archives || [];
    // Archive URL format: https://api.chess.com/pub/player/{username}/games/{YYYY}/{MM}
    const api: Archive[] = archiveUrls.map((url) => {
      const parts = url.split('/');
      return { year: parseInt(parts[parts.length - 2], 10), month: parseInt(parts[parts.length - 1], 10) };
    });
    const now = localMonth(Date.now());
    const apiKeys = new Set(api.map(monthKey));
    // An archive month ahead of the local one (time zones behind the platform's) is shown in its local month
    const archives = api.filter((archive) => monthIndex(archive) <= monthIndex(now));
    const previous = shiftMonth(now, -1);
    if (!apiKeys.has(monthKey(now)) && apiKeys.has(monthKey(previous))) {
      const games = await fetchArchiveMonth(username, previous);
      if (games.some((game) => game.endTime !== undefined && monthKey(localMonth(game.endTime)) === monthKey(now))) archives.push(now);
    }
    archives.sort((a, b) => monthIndex(b) - monthIndex(a));
    players.set(username.toLowerCase(), { api: apiKeys, listed: new Set(archives.map(monthKey)) });
    return { username, archives };
  },
  async fetchGames(username, archive) {
    const player = players.get(username.toLowerCase());
    const wanted = monthKey(archive);
    // Without the archive list (not fetched yet) only the month's own archive
    const months = player ? [-1, 0, 1].map((by) => shiftMonth(archive, by)).filter((month) => player.api.has(monthKey(month))) : [archive];
    const pages = await Promise.all(months.map(async (month) => ({ month, games: await fetchArchiveMonth(username, month) })));
    const games = pages.flatMap(({ month, games }) =>
      games.filter((game) => {
        if (game.endTime === undefined) return monthKey(month) === wanted;
        const local = monthKey(localMonth(game.endTime));
        if (local === wanted) return true;
        // Its local month isn't listed: it stays in its archive's month
        return monthKey(month) === wanted && !(player?.listed.has(local) ?? false);
      })
    );
    // Newest first
    return { games: [...games].sort((a, b) => (b.endTime ?? 0) - (a.endTime ?? 0)) };
  },
};

/** Result codes of the side that didn't win (https://www.chess.com/news/view/published-data-api) */
const TERMINATIONS: Record<string, Termination> = {
  checkmated: 'checkmate',
  resigned: 'resignation',
  timeout: 'timeout',
  abandoned: 'abandoned',
  agreed: 'agreement',
  repetition: 'repetition',
  stalemate: 'stalemate',
  insufficient: 'insufficient',
  timevsinsufficient: 'insufficient',
  '50move': 'fiftyMoves',
};
const DRAWS = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', 'timevsinsufficient', '50move']);

/** Winner and how the game ended, from both players' result codes */
function gameResult(white?: string, black?: string): Pick<ImportedGameData, 'winner' | 'termination'> {
  if (white === 'win') return { winner: 'w', termination: TERMINATIONS[black ?? ''] ?? 'other' };
  if (black === 'win') return { winner: 'b', termination: TERMINATIONS[white ?? ''] ?? 'other' };
  if (white && DRAWS.has(white)) return { winner: null, termination: TERMINATIONS[white] };
  return {};
}

/**
 * Opening name from the ECOUrl header, e.g. ".../openings/Sicilian-Defense-Open-Najdorf-Variation-6.Be3"
 * → "Sicilian Defense Open Najdorf Variation" (the trailing moves are dropped)
 */
function openingName(url: string | undefined): string | undefined {
  const slug = url?.split('/openings/')[1];
  if (!slug) return undefined;
  const words = decodeURIComponent(slug).split('-');
  const movesStart = words.findIndex((word) => /^\d+\./.test(word));
  const name = words.slice(0, movesStart >= 0 ? movesStart : undefined).join(' ').trim();
  return name || undefined;
}
