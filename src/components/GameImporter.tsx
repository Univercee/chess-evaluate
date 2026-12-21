import { memo, FormEvent, useEffect, useRef, useState } from 'react';
import { Chess, validateFen } from 'chess.js';
import { ChevronDown, ChevronLeft, Download, UserRound } from 'lucide-react';
import { getLocale, t, useLanguage } from '../i18n';
import { TimeClassIcon, timeClassLabel } from './TimeClassIcon';
import { chessComSource } from '../importers/chesscom';
import { lichessSource } from '../importers/lichess';
import { PreparedGame, prepareImportedGame } from '../importers/prepareGame';
import { terminationFromHeader } from '../outcome';
import { goal } from '../analytics';
import { readSavedUsername, writeSavedUsername } from '../importers/savedUsername';
import { CachedMonth, isStale, mergeNewestPage, REFRESH_MS } from '../importers/gameCache';
import { Archive, GameSource, ImportedGameData, ImportedPlayer, Platform, RateLimitError, UserNotFoundError } from '../importers/types';

export type { ImportedPlayers } from '../importers/prepareGame';

interface GameImporterProps {
  onGameLoad: (game: PreparedGame) => void;
  /** A game loaded elsewhere (the profile screen): shown as the loaded game and collapses the panel */
  external?: { game: ImportedGameData; summary: string } | null;
  className?: string;
}

const SOURCES: GameSource[] = [chessComSource, lichessSource];

function formatArchive(archive: Archive) {
  return new Date(archive.year, archive.month - 1).toLocaleDateString(getLocale(), { year: 'numeric', month: 'long' });
}

function formatGameDate(game: ImportedGameData) {
  if (!game.endTime) return '';
  return new Date(game.endTime).toLocaleDateString(getLocale(), { month: 'short', day: 'numeric' });
}

function playerName(player: ImportedPlayer, fallback: string) {
  return player.username ?? player.name ?? fallback;
}

const archiveKey = (archive: Archive) => `${archive.year}-${archive.month}`;

/** How many of the newest months "Import last game" looks through before giving up */
const LAST_GAME_MONTHS = 6;

/** Import source tabs: the two platforms, or pasted PGN / FEN */
type ImportTab = Platform | 'pgn' | 'fen';
const PASTE_TABS: { id: 'pgn' | 'fen'; label: string }[] = [
  { id: 'pgn', label: 'PGN' },
  { id: 'fen', label: 'FEN' },
];

/** A PGN header value, without the "?" placeholder of unknown values */
const headerValue = (value: string | undefined) => (value && value !== '?' ? value : undefined);

/**
 * A pasted PGN as game data (only the first game of a multi-game file); throws when unreadable.
 * A FEN header (set-up position) is kept: the game then starts from it.
 */
function pgnGameData(text: string): ImportedGameData {
  const first = text.indexOf('[Event');
  const second = first >= 0 ? text.indexOf('[Event', first + 1) : -1;
  const pgn = (second > 0 ? text.slice(0, second) : text).trim();
  const chess = new Chess();
  chess.loadPgn(pgn);
  const headers = chess.getHeaders();
  const result = headers.Result;
  return {
    platform: 'local',
    pgn,
    white: { name: headerValue(headers.White), rating: Number(headers.WhiteElo) || undefined },
    black: { name: headerValue(headers.Black), rating: Number(headers.BlackElo) || undefined },
    winner: result === '1-0' ? 'w' : result === '0-1' ? 'b' : result === '1/2-1/2' ? null : undefined,
    termination: terminationFromHeader(headers.Termination),
    timeControl: headerValue(headers.TimeControl),
  };
}

/** A pasted position as a game without moves, starting from it; null when the FEN is invalid */
function fenGameData(text: string): ImportedGameData | null {
  const fen = text.trim().replace(/\s+/g, ' ');
  if (!validateFen(fen).ok) return null;
  return { platform: 'local', pgn: `[SetUp "1"]\n[FEN "${fen}"]\n\n*`, white: {}, black: {} };
}

/**
 * Sidebar panel for importing games from Chess.com or Lichess by username, or from a pasted PGN or FEN.
 * Each platform keeps its own username, archives and games (cached per month) after a game is
 * loaded: the panel collapses to a summary and can be reopened to pick another game. The newest
 * months are checked for new games again when they are shown (gameCache.ts).
 */
export const GameImporter = memo(function GameImporter({ onGameLoad, external, className = '' }: GameImporterProps) {
  // Memoized, so it follows the language itself
  useLanguage();
  const [platform, setPlatform] = useState<ImportTab>('chesscom');
  const [isOpen, setIsOpen] = useState(true);
  const [loadedGame, setLoadedGame] = useState<ImportedGameData | null>(null);
  const [summary, setSummary] = useState('');

  useEffect(() => {
    if (!external) return;
    setLoadedGame(external.game);
    setSummary(external.summary);
    setIsOpen(false);
  }, [external]);

  // `perspective` overrides the searched player's color (a pasted FEN is shown from the side to move)
  const loadGame = (gameData: ImportedGameData, context: string, searchedPlayer: string, perspective?: 'w' | 'b') => {
    const prepared = prepareImportedGame(gameData, searchedPlayer);
    setLoadedGame(gameData);
    setSummary(context);
    setIsOpen(false);
    onGameLoad(perspective ? { ...prepared, perspective } : prepared);
    // Where the game came from (a pasted game is 'local': its summary tells FEN from PGN)
    goal('import', { source: gameData.platform === 'local' ? (context === 'FEN' ? 'fen' : 'pgn') : gameData.platform });
  };

  return (
    <div className={`bg-gray-800 rounded-lg p-3 ${className}`}>
      {/* Same header as the other sidebar panels: chevron before the title */}
      <h2>
        <button
          onClick={() => setIsOpen((open) => !open)}
          className="max-w-full inline-flex items-center gap-1 text-left text-sm text-gray-400 hover:text-white transition-colors"
          aria-expanded={isOpen}
        >
          <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${isOpen ? '' : '-rotate-90'}`} />
          <span className="truncate">{t('import.title')}</span>
        </button>
      </h2>
      {/* Collapsed: what is loaded, aligned with the title (chevron 16px + gap 4px) */}
      {!isOpen && summary && (
        <button onClick={() => setIsOpen(true)} className="block max-w-full pl-5 mt-1 text-left text-white font-medium truncate">
          {summary}
        </button>
      )}

      <div className={isOpen ? 'mt-2 space-y-2' : 'hidden'}>
        {/* Platform tabs */}
        <div className="grid grid-cols-[1fr_1fr_auto_auto] gap-1 p-1 bg-gray-900 rounded-md" role="tablist">
          {[...SOURCES.map((source) => ({ id: source.platform as ImportTab, label: source.label })), ...PASTE_TABS].map(
            ({ id, label }) => (
              <button
                key={id}
                role="tab"
                aria-selected={platform === id}
                onClick={() => setPlatform(id)}
                className={`py-1 px-2 rounded text-sm font-medium transition-colors ${
                  platform === id ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            )
          )}
        </div>

        {/* Both stay mounted so switching tabs keeps each platform's state */}
        {SOURCES.map((source) => (
          <div key={source.platform} className={platform === source.platform ? 'space-y-2 mb-0' : 'hidden'}>
            <SourceBrowser source={source} isVisible={isOpen && platform === source.platform} loadedGame={loadedGame} onLoad={loadGame} />
          </div>
        ))}
        {/* Kept mounted too, so pasted text survives tab switches */}
        {PASTE_TABS.map(({ id }) => (
          <div key={id} className={platform === id ? '' : 'hidden'}>
            <PasteImport kind={id} onLoad={loadGame} />
          </div>
        ))}
      </div>
    </div>
  );
});

interface PasteImportProps {
  kind: 'pgn' | 'fen';
  onLoad: (game: ImportedGameData, summary: string, searchedPlayer: string, perspective?: 'w' | 'b') => void;
}

/**
 * Paste a PGN (a game, possibly from a set-up position) or a FEN (a position to analyze from)
 */
function PasteImport({ kind, onLoad }: PasteImportProps) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (kind === 'fen') {
      const game = fenGameData(text);
      if (!game) {
        setError(t('import.invalidFen'));
        return;
      }
      // Seen from the side to move
      onLoad(game, 'FEN', '', game.pgn.includes(' b ') ? 'b' : 'w');
      return;
    }
    try {
      const game = pgnGameData(text);
      const white = game.white.name;
      const black = game.black.name;
      onLoad(game, white || black ? `${white ?? '?'} – ${black ?? '?'}` : 'PGN', '');
    } catch {
      setError(t('import.invalidPgn'));
    }
  };

  const field =
    'w-full px-3 py-2 bg-gray-900 text-white text-xs font-mono rounded-md border border-gray-700 focus:border-gray-500 outline-none placeholder:font-sans placeholder:text-sm';

  return (
    <form onSubmit={submit} className="space-y-2">
      {kind === 'pgn' ? (
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('import.pgnPlaceholder')}
          aria-label={t('import.pgnPlaceholder')}
          rows={6}
          spellCheck={false}
          className={`${field} resize-y`}
        />
      ) : (
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('import.fenPlaceholder')}
          aria-label={t('import.fenPlaceholder')}
          spellCheck={false}
          className={field}
        />
      )}
      {error && <p className="text-sm text-red-400">{error}</p>}
      <button
        type="submit"
        disabled={!text.trim()}
        className="w-full py-2 bg-steel-blue hover:bg-steel-blue-dark disabled:bg-gray-700 disabled:text-gray-500 text-white rounded-md font-medium transition-colors"
      >
        {t('import.load')}
      </button>
    </form>
  );
}

interface SourceBrowserProps {
  source: GameSource;
  isVisible: boolean;
  loadedGame: ImportedGameData | null;
  onLoad: (game: ImportedGameData, summary: string, searchedPlayer: string) => void;
}

/**
 * Username search, month list and game list for one platform
 */
function SourceBrowser({ source, isVisible, loadedGame, onLoad }: SourceBrowserProps) {
  // Username remembered after a successful search; while set it replaces the input
  const [savedUsername, setSavedUsername] = useState(() => readSavedUsername(source.platform));
  const [username, setUsername] = useState(savedUsername ?? '');
  const inputRef = useRef<HTMLInputElement>(null);
  // Canonical username the archives belong to (the input may have been edited since)
  const [owner, setOwner] = useState('');
  const [archives, setArchives] = useState<Archive[]>([]);
  const [selectedArchive, setSelectedArchive] = useState<Archive | null>(null);
  const [games, setGames] = useState<ImportedGameData[]>([]);
  const [cursor, setCursor] = useState<number | undefined>();
  const [loading, setLoading] = useState(false);
  // Requests running: a month's check for new games may still run while another month loads
  const pending = useRef(0);
  const startLoading = () => {
    pending.current++;
    setLoading(true);
  };
  const stopLoading = () => {
    pending.current--;
    if (pending.current === 0) setLoading(false);
  };
  const [error, setError] = useState<string | null>(null);
  // Games (and the next-page cursor) per month, so going back and forth doesn't refetch; months that
  // may still grow are checked for new games again (isStale)
  const cache = useRef(new Map<string, CachedMonth>());
  // When the month list was fetched: "Import last game" fetches it again once stale (a new month)
  const archivesAt = useRef(0);
  // The month shown, for a check for new games that ends after another month was opened
  const shownArchive = useRef<string | null>(null);
  shownArchive.current = selectedArchive && archiveKey(selectedArchive);
  const listRef = useRef<HTMLDivElement>(null);
  const loadedRef = useRef<HTMLButtonElement>(null);

  // When the list is shown again, bring the loaded game into view (without scrolling the page)
  useEffect(() => {
    const list = listRef.current;
    const loaded = loadedRef.current;
    if (isVisible && list && loaded) {
      list.scrollTop = loaded.offsetTop - (list.clientHeight - loaded.offsetHeight) / 2;
    }
  }, [isVisible, selectedArchive]);

  const errorMessage = (err: unknown) =>
    err instanceof UserNotFoundError
      ? t('import.userNotFound')
      : err instanceof RateLimitError
        ? t('import.rateLimited')
        : t('import.fetchFailed');

  // Remember a username once it's confirmed to exist (the platform found the player)
  const rememberUsername = (name: string) => {
    writeSavedUsername(source.platform, name);
    setSavedUsername(name);
    setUsername(name);
  };

  // Forget the saved username: back to an empty input and empty lists
  const changeUsername = () => {
    writeSavedUsername(source.platform, null);
    setSavedUsername(null);
    setUsername('');
    setOwner('');
    setArchives([]);
    setSelectedArchive(null);
    setGames([]);
    setCursor(undefined);
    setError(null);
    cache.current.clear();
    // Focus once the input is rendered
    setTimeout(() => inputRef.current?.focus());
  };

  const search = async () => {
    const name = username.trim();
    if (!name) return;
    setError(null);
    startLoading();
    try {
      const result = await source.fetchArchives(name);
      if (result.archives.length === 0) {
        setError(t('import.noArchives'));
        return;
      }
      setOwner(result.username);
      rememberUsername(result.username);
      setArchives(result.archives);
      archivesAt.current = Date.now();
      setSelectedArchive(null);
      setGames([]);
      cache.current.clear();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      stopLoading();
    }
  };

  /**
   * A month's games: from the cache, or fetched (its newest page) when not cached or when the month
   * may have grown since (new games merged on top of the cached ones)
   */
  const monthGames = async (ownerName: string, archive: Archive): Promise<CachedMonth> => {
    const key = archiveKey(archive);
    const cached = cache.current.get(key);
    if (cached && !isStale(archive, cached)) return cached;
    const page = await source.fetchGames(ownerName, archive);
    const entry = { ...mergeNewestPage(cached, page), at: Date.now() };
    cache.current.set(key, entry);
    return entry;
  };

  // Show a month: its cached games at once, then any new ones
  const showArchive = async (archive: Archive) => {
    const key = archiveKey(archive);
    const cached = cache.current.get(key);
    setGames(cached?.games ?? []);
    setCursor(cached?.cursor);
    if (!isStale(archive, cached)) return;
    startLoading();
    try {
      const entry = await monthGames(owner, archive);
      if (shownArchive.current !== key) return;
      setGames(entry.games);
      setCursor(entry.cursor);
    } catch (err) {
      if (shownArchive.current === key) setError(errorMessage(err));
    } finally {
      stopLoading();
    }
  };

  const openArchive = (archive: Archive) => {
    setSelectedArchive(archive);
    shownArchive.current = archiveKey(archive);
    setError(null);
    showArchive(archive);
  };

  // The panel shown again (a game played meanwhile): the shown month is checked for new games
  useEffect(() => {
    if (isVisible && selectedArchive && owner && !loading) showArchive(selectedArchive);
    // Only when the panel becomes visible
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVisible]);

  // The next (older) page of the shown month
  const fetchPage = async (archive: Archive, current: ImportedGameData[], from?: number) => {
    startLoading();
    try {
      const page = await source.fetchGames(owner, archive, from);
      const all = [...current, ...page.games];
      const cached = cache.current.get(archiveKey(archive));
      cache.current.set(archiveKey(archive), { games: all, cursor: page.cursor, at: cached?.at ?? Date.now() });
      setGames(all);
      setCursor(page.cursor);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      stopLoading();
    }
  };

  // The month and player are passed explicitly when state hasn't caught up yet (import last game)
  const load = (game: ImportedGameData, archive = selectedArchive, ownerName = owner) => {
    try {
      onLoad(game, [ownerName, archive && formatArchive(archive)].filter(Boolean).join(' · '), ownerName);
    } catch {
      setError(t('import.loadFailed'));
    }
  };

  /**
   * Load the player's newest game: newest month with games (fetching archives unless already
   * loaded for this player), then its first game. The list is left on that month, with the game
   * highlighted, as if it had been picked by hand.
   */
  const importLastGame = async () => {
    const name = username.trim();
    if (!name) return;
    setError(null);
    startLoading();
    try {
      let currentOwner = owner;
      let currentArchives = archives;
      const samePlayer = !!owner && owner.toLowerCase() === name.toLowerCase();
      // The month list again once stale too: a new month may have begun since
      if (!samePlayer || Date.now() - archivesAt.current >= REFRESH_MS) {
        const result = await source.fetchArchives(name);
        if (result.archives.length === 0) {
          setError(t('import.noArchives'));
          return;
        }
        currentOwner = result.username;
        currentArchives = result.archives;
        archivesAt.current = Date.now();
        // Another player's months; the same player's cached months stay (checked again when stale)
        if (!samePlayer) cache.current.clear();
        setOwner(currentOwner);
        rememberUsername(currentOwner);
        setArchives(currentArchives);
      }

      // Recent months can be empty (Lichess lists every month since registration)
      for (const archive of currentArchives.slice(0, LAST_GAME_MONTHS)) {
        const entry = await monthGames(currentOwner, archive);
        if (entry.games.length > 0) {
          setSelectedArchive(archive);
          shownArchive.current = archiveKey(archive);
          setGames(entry.games);
          setCursor(entry.cursor);
          load(entry.games[0], archive, currentOwner);
          return;
        }
      }
      setError(t('import.noRecentGames'));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      stopLoading();
    }
  };

  const listClass = 'max-h-72 overflow-y-auto bg-gray-900 rounded-md p-1 space-y-1';

  return (
    <>
      {/* Saved username replaces the input; the searches below keep working with it */}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          search();
        }}
      >
        {savedUsername ? (
          <div
            className="flex-1 min-w-0 flex items-center gap-2 px-3 py-2 bg-gray-900 border border-gray-700 rounded-md text-white"
            title={`${source.label}: ${savedUsername}`}
          >
            <UserRound className="w-4 h-4 shrink-0 text-gray-400" aria-hidden />
            <span className="truncate font-medium">{savedUsername}</span>
          </div>
        ) : (
          <input
            ref={inputRef}
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder={`${t('import.usernamePlaceholder')} (${source.label})`}
            aria-label={`${t('import.usernamePlaceholder')} (${source.label})`}
            className="flex-1 min-w-0 px-3 py-2 bg-gray-700 border border-gray-600 rounded-md text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-glow focus:border-transparent"
            disabled={loading}
          />
        )}
        <button
          type="submit"
          disabled={loading || !username.trim()}
          className="px-3 py-2 bg-steel-blue hover:bg-steel-blue-dark disabled:bg-gray-600 disabled:cursor-not-allowed text-white font-medium rounded-md transition-colors"
        >
          {t('import.search')}
        </button>
      </form>

      <button
        onClick={importLastGame}
        disabled={loading || !username.trim()}
        className="w-full flex items-center justify-center gap-2 py-1.5 bg-gray-700 hover:bg-gray-600 disabled:opacity-50 disabled:hover:bg-gray-700 disabled:cursor-not-allowed text-white text-sm font-medium rounded-md transition-colors"
      >
        <Download className="w-4 h-4" />
        {t('import.lastGame')}
      </button>

      {savedUsername && (
        <button
          onClick={changeUsername}
          disabled={loading}
          className="block mx-auto text-xs text-gray-400 hover:text-white underline underline-offset-2 disabled:opacity-50 transition-colors"
        >
          {t('import.changeUsername')}
        </button>
      )}

      {error && <div className="p-2 bg-red-900/50 border border-red-700 rounded-md text-red-200 text-sm">{error}</div>}

      {/* Month list */}
      {archives.length > 0 && !selectedArchive && (
        <>
          <div className="text-sm text-gray-400 px-1">
            {t('import.archives')} · {owner}
          </div>
          <div className={listClass}>
            {archives.map((archive) => (
              <button
                key={archiveKey(archive)}
                onClick={() => openArchive(archive)}
                className="w-full text-left px-3 py-1.5 hover:bg-gray-700 rounded text-white capitalize transition-colors"
              >
                {formatArchive(archive)}
              </button>
            ))}
          </div>
        </>
      )}

      {/* Game list */}
      {selectedArchive && (
        <>
          <button
            onClick={() => setSelectedArchive(null)}
            className="flex items-center gap-1 text-sm text-gray-300 hover:text-white px-1 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            <span className="capitalize">{formatArchive(selectedArchive)}</span>
            {games.length > 0 && <span className="text-gray-500">({games.length}{cursor !== undefined && '+'})</span>}
          </button>
          {games.length > 0 && (
            <div ref={listRef} className={`relative ${listClass}`}>
              {games.map((game, index) => {
                const isLoaded = game === loadedGame;
                // The searched player first, whatever their color; the squares tell the colors
                const ownerIsBlack = game.black.username?.toLowerCase() === owner.toLowerCase();
                const sides = ownerIsBlack ? (['b', 'w'] as const) : (['w', 'b'] as const);
                return (
                  <button
                    key={index}
                    ref={isLoaded ? loadedRef : undefined}
                    onClick={() => load(game)}
                    className={`w-full text-left px-2 py-1.5 rounded transition-colors ${
                      isLoaded ? 'bg-steel-blue/30 ring-1 ring-steel-blue' : 'hover:bg-gray-700'
                    }`}
                  >
                    <div className="text-sm text-white font-medium break-words">
                      {sides.map((side, i) => {
                        const player = side === 'w' ? game.white : game.black;
                        return (
                          <span key={side}>
                            {i > 0 && <span className="text-gray-500 font-normal"> – </span>}
                            <span
                              className={`inline-block w-2.5 h-2.5 mr-1.5 align-[-1px] rounded-sm border border-gray-500 ${side === 'w' ? 'bg-gray-100' : 'bg-gray-950'}`}
                              aria-label={t(side === 'w' ? 'player.white' : 'player.black')}
                            />
                            {playerName(player, t(side === 'w' ? 'player.white' : 'player.black'))}
                            <span className="text-gray-500 font-normal"> {player.rating}</span>
                          </span>
                        );
                      })}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-gray-400">
                      <TimeClassIcon timeClass={game.timeClass} />
                      {[game.timeClass && timeClassLabel(game.timeClass), formatGameDate(game)].filter(Boolean).join(' · ')}
                    </div>
                  </button>
                );
              })}
              {cursor !== undefined && (
                <button
                  onClick={() => fetchPage(selectedArchive, games, cursor)}
                  disabled={loading}
                  className="w-full py-1.5 text-sm text-glow hover:bg-gray-700 disabled:text-gray-500 rounded transition-colors"
                >
                  {loading ? t('import.loading') : t('import.loadMore')}
                </button>
              )}
            </div>
          )}
          {games.length === 0 && !loading && !error && (
            <p className="text-sm text-gray-400 px-1">{t('import.noGames')}</p>
          )}
        </>
      )}

      {loading && games.length === 0 && <div className="text-sm text-gray-400 px-1">{t('import.loading')}</div>}

      {archives.length === 0 && !loading && !error && !savedUsername && (
        <p className="text-xs text-gray-400 px-1">{t('import.hint')}</p>
      )}
    </>
  );
}
