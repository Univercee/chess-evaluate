import { FormEvent, ReactNode, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { getLocale, t, TranslationKey } from '../i18n';
import { chessComSource } from '../importers/chesscom';
import { lichessSource } from '../importers/lichess';
import { readSavedUsername, writeSavedUsername } from '../importers/savedUsername';
import { GameSource, Platform, RateLimitError, Termination, UserNotFoundError } from '../importers/types';
import { useChessComAvatar } from '../components/PlayerBar';
import { withLang } from '../routing';
import type { OpenGameState } from '../App';
import { collectGames, CollectedGames, CollectProgress } from './collectGames';
import { loadOpeningBook, OpeningBook } from '../openings/book';
import { computeStats, Outcome, PlayerGame, Record3, toPlayerGames } from './stats';
import { ActivityChart, OUTCOME_COLORS, OutcomeBar, RatingChart } from './ProfileCharts';

const SOURCES: Record<Platform, GameSource> = { chesscom: chessComSource, lichess: lichessSource };
const PERIODS = [1, 3, 6, 12] as const;
const DEFAULT_PERIOD = 3;
const RECENT_GAMES = 20;

const TIME_CLASS_KEYS: Record<string, TranslationKey> = {
  ultraBullet: 'tc.ultraBullet',
  bullet: 'tc.bullet',
  blitz: 'tc.blitz',
  rapid: 'tc.rapid',
  classical: 'tc.classical',
  daily: 'tc.daily',
  correspondence: 'tc.correspondence',
};
const timeClassLabel = (tc: string) => (TIME_CLASS_KEYS[tc] ? t(TIME_CLASS_KEYS[tc]) : tc);

const TERMINATION_KEYS: Record<Termination, TranslationKey> = {
  checkmate: 'termination.checkmate',
  resignation: 'termination.resignation',
  timeout: 'termination.timeout',
  agreement: 'termination.agreement',
  repetition: 'termination.repetition',
  stalemate: 'termination.stalemate',
  insufficient: 'termination.insufficient',
  fiftyMoves: 'termination.fiftyMoves',
  abandoned: 'termination.abandoned',
  other: 'termination.other',
};

const OUTCOME_KEYS: Record<Outcome, TranslationKey> = { win: 'profile.win', draw: 'profile.draw', loss: 'profile.loss' };

type Status =
  | { state: 'idle' }
  | { state: 'loading'; progress: CollectProgress | null }
  | { state: 'done'; data: CollectedGames }
  | { state: 'error'; message: string };

/**
 * Player profile: collects a player's games for a period and shows statistics.
 * The route (/profile/:platform/:username?period=N) drives the collection, so a link opens it.
 */
export function ProfileScreen() {
  const params = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const routePlatform: Platform | null =
    params.platform === 'chesscom' || params.platform === 'lichess' ? params.platform : null;
  const routeUsername = routePlatform ? params.username ?? null : null;
  const period = PERIODS.find((p) => String(p) === searchParams.get('period')) ?? DEFAULT_PERIOD;

  // Form: defaults to the route, otherwise the username remembered by the importer
  const [platform, setPlatform] = useState<Platform>(routePlatform ?? 'chesscom');
  const [username, setUsername] = useState(routeUsername ?? readSavedUsername(routePlatform ?? 'chesscom') ?? '');
  const [formPeriod, setFormPeriod] = useState<number>(period);
  const [status, setStatus] = useState<Status>({ state: 'idle' });
  const [timeClass, setTimeClass] = useState<string | null>(null);
  const [abort, setAbort] = useState<AbortController | null>(null);
  // Bumped by "Collect" so pressing it again for the same player and period collects again
  const [runId, setRunId] = useState(0);

  useEffect(() => {
    if (routePlatform) setPlatform(routePlatform);
    if (routeUsername) setUsername(routeUsername);
    setFormPeriod(period);
  }, [routePlatform, routeUsername, period]);

  // Collect whenever the route names a player
  useEffect(() => {
    if (!routePlatform || !routeUsername) {
      setStatus({ state: 'idle' });
      return;
    }
    const controller = new AbortController();
    setAbort(controller);
    // Fetch the opening book alongside the games (errors surface where it is used)
    loadOpeningBook().catch(() => {});
    setStatus({ state: 'loading', progress: null });
    setTimeClass(null);
    collectGames(SOURCES[routePlatform], routeUsername, period, {
      signal: controller.signal,
      onProgress: (progress) => !controller.signal.aborted && setStatus({ state: 'loading', progress }),
    })
      .then((data) => {
        if (controller.signal.aborted) return;
        writeSavedUsername(routePlatform, data.username);
        setStatus({ state: 'done', data });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setStatus({
          state: 'error',
          message:
            err instanceof UserNotFoundError
              ? t('import.userNotFound')
              : err instanceof RateLimitError
                ? t('import.rateLimited')
                : t('import.fetchFailed'),
        });
      })
      .finally(() => setAbort((current) => (current === controller ? null : current)));
    return () => controller.abort();
  }, [routePlatform, routeUsername, period, runId]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const name = username.trim();
    if (!name) return;
    navigate(withLang(`/profile/${platform}/${encodeURIComponent(name)}`, { period: String(formPeriod) }));
    setRunId((id) => id + 1);
  };

  const stop = () => {
    abort?.abort();
    setStatus({ state: 'idle' });
  };

  return (
    <div className="w-full max-w-6xl flex flex-col gap-4">
      <form onSubmit={submit} className="bg-gray-800 rounded-lg p-3 flex flex-wrap items-center gap-2">
        <div className="grid grid-cols-2 gap-1 p-1 bg-gray-900 rounded-md" role="tablist">
          {(Object.keys(SOURCES) as Platform[]).map((p) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={platform === p}
              onClick={() => {
                setPlatform(p);
                if (p !== platform) setUsername(readSavedUsername(p) ?? '');
              }}
              className={`px-3 py-1 rounded text-sm font-medium transition-colors ${
                platform === p ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white'
              }`}
            >
              {SOURCES[p].label}
            </button>
          ))}
        </div>
        <input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder={t('import.usernamePlaceholder')}
          aria-label={t('import.usernamePlaceholder')}
          className="flex-1 min-w-40 px-3 py-1.5 bg-gray-900 text-white rounded-md border border-gray-700 focus:border-gray-500 outline-none"
        />
        <div className="flex gap-1 p-1 bg-gray-900 rounded-md" role="group" aria-label={t('profile.period')}>
          {PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={formPeriod === p}
              onClick={() => setFormPeriod(p)}
              className={`px-2 py-1 rounded text-sm font-medium transition-colors ${
                formPeriod === p ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white'
              }`}
            >
              {t(`profile.period${p}` as TranslationKey)}
            </button>
          ))}
        </div>
        <button
          type="submit"
          disabled={!username.trim()}
          className="px-4 py-1.5 bg-green-700 hover:bg-green-600 disabled:bg-gray-700 disabled:text-gray-500 text-white rounded-md font-medium transition-colors"
        >
          {t('profile.collect')}
        </button>
      </form>

      {status.state === 'idle' && <p className="text-gray-400 text-sm text-center">{t('profile.hint')}</p>}
      {status.state === 'error' && <p className="text-red-400 text-sm text-center">{status.message}</p>}
      {status.state === 'loading' && <LoadingCard progress={status.progress} onStop={stop} />}
      {status.state === 'done' && routePlatform && (
        <ProfileResults
          data={status.data}
          platform={routePlatform}
          months={period}
          timeClass={timeClass}
          onTimeClassChange={setTimeClass}
        />
      )}
    </div>
  );
}

function LoadingCard({ progress, onStop }: { progress: CollectProgress | null; onStop: () => void }) {
  const percent = progress?.monthsTotal ? Math.round((progress.monthsDone / progress.monthsTotal) * 100) : 0;
  return (
    <div className="bg-gray-800 rounded-lg p-3 flex flex-col gap-2">
      <div className="flex items-center gap-2 text-sm text-gray-300">
        <span className="flex-1">
          {progress?.isRateLimited ? t('profile.rateLimitWait') : t('profile.collecting')}
          {progress && (
            <span className="text-gray-400">
              {' '}
              · {t('profile.months')}: {progress.monthsDone}/{progress.monthsTotal} · {t('profile.games')}: {progress.games}
            </span>
          )}
        </span>
        <button
          onClick={onStop}
          className="shrink-0 px-2 py-0.5 text-xs text-gray-300 hover:text-white bg-gray-700 hover:bg-gray-600 rounded transition-colors"
        >
          {t('review.stop')}
        </button>
      </div>
      <div className="h-1.5 bg-gray-900 rounded-full overflow-hidden" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full bg-green-500 transition-[width]" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

function Card({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`bg-gray-800 rounded-lg p-3 flex flex-col gap-2 min-w-0 ${className}`}>
      <h2 className="text-base font-semibold text-white">{title}</h2>
      {children}
    </section>
  );
}

/** "12 / 3 / 9" in win/draw/loss colors' neighbors (text stays in text colors) plus the score */
function RecordLine({ record }: { record: Record3 }) {
  return (
    <div className="flex items-center gap-3 text-sm tabular-nums">
      {(['win', 'draw', 'loss'] as const).map((outcome) => (
        <span key={outcome} className="flex items-center gap-1 text-gray-200">
          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: OUTCOME_COLORS[outcome] }} />
          {record[outcome]}
        </span>
      ))}
      <span className="ml-auto text-gray-400">{record.score.toFixed(0)}%</span>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-2 text-sm">
      <span className="text-gray-400 truncate">{label}</span>
      <span className="text-white font-semibold tabular-nums shrink-0">{value}</span>
    </div>
  );
}

interface ProfileResultsProps {
  data: CollectedGames;
  platform: Platform;
  months: number;
  timeClass: string | null;
  onTimeClassChange: (tc: string | null) => void;
}

function ProfileResults({ data, platform, months, timeClass, onTimeClassChange }: ProfileResultsProps) {
  const navigate = useNavigate();
  const avatar = useChessComAvatar(platform === 'chesscom' ? data.username : undefined);
  // Openings come from the moves with the opening book (a separate chunk, usually loaded by now);
  // if it fails to load, the platforms' own opening names are used
  const [book, setBook] = useState<OpeningBook | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    loadOpeningBook()
      .then((loaded) => !cancelled && setBook(loaded))
      .catch(() => !cancelled && setBook(null));
    return () => {
      cancelled = true;
    };
  }, []);
  const allGames = useMemo(
    () => (book === undefined ? [] : toPlayerGames(data.games, data.username, book)),
    [data, book]
  );
  const timeClasses = useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of allGames) counts.set(g.game.timeClass ?? 'other', (counts.get(g.game.timeClass ?? 'other') ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([tc]) => tc);
  }, [allGames]);
  const games = useMemo(
    () => (timeClass ? allGames.filter((g) => (g.game.timeClass ?? 'other') === timeClass) : allGames),
    [allGames, timeClass]
  );
  const stats = useMemo(() => computeStats(games, months, timeClass), [games, months, timeClass]);

  const openGame = (g: PlayerGame) => {
    const date = g.game.endTime ? new Date(g.game.endTime).toLocaleDateString(getLocale()) : '';
    const state: OpenGameState = {
      importGame: g.game,
      searchedPlayer: data.username,
      summary: [data.username, date].filter(Boolean).join(' · '),
    };
    navigate(withLang('/'), { state });
  };

  const formatMoves = (value: number | null) => (value === null ? '—' : value.toFixed(0));
  const signed = (value: number) => (value > 0 ? `+${value}` : String(value));

  if (book === undefined) return <p className="text-gray-400 text-sm text-center">{t('import.loading')}</p>;

  return (
    <>
      {/* Player and time-class filter */}
      <div className="flex flex-wrap items-center gap-3">
        {avatar ? (
          <img src={avatar} alt="" className="w-10 h-10 rounded-md object-cover bg-gray-700" />
        ) : (
          <div className="w-10 h-10 rounded-md bg-gray-700" />
        )}
        <div className="min-w-0">
          <div className="text-white font-semibold text-lg truncate">{data.username}</div>
          <div className="text-gray-400 text-xs">
            {SOURCES[platform].label} · {t(`profile.period${months}` as TranslationKey)} · {allGames.length} {t('profile.gamesShort')}
          </div>
        </div>
        <div className="ml-auto flex flex-wrap gap-1 p-1 bg-gray-800 rounded-md" role="group" aria-label={t('profile.timeControl')}>
          {[null, ...timeClasses].map((tc) => (
            <button
              key={tc ?? 'all'}
              aria-pressed={timeClass === tc}
              onClick={() => onTimeClassChange(tc)}
              className={`px-2 py-1 rounded text-sm font-medium transition-colors ${
                timeClass === tc ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white'
              }`}
            >
              {tc ? timeClassLabel(tc) : t('profile.allTimeClasses')}
            </button>
          ))}
        </div>
      </div>

      {games.length === 0 ? (
        <p className="text-gray-400 text-sm text-center">{t('profile.noGames')}</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          <Card title={t('profile.results')}>
            <div className="text-3xl font-bold text-white tabular-nums">
              {stats.overall.score.toFixed(0)}%
              <span className="ml-2 text-sm font-normal text-gray-400">
                {stats.overall.total} {t('profile.gamesShort')}
              </span>
            </div>
            <OutcomeBar record={stats.overall} />
            <div className="flex justify-between text-xs text-gray-400">
              {(['win', 'draw', 'loss'] as const).map((outcome) => (
                <span key={outcome}>
                  {t(OUTCOME_KEYS[outcome])}: <span className="text-gray-200 tabular-nums">{stats.overall[outcome]}</span>
                </span>
              ))}
            </div>
            {(['white', 'black'] as const).map((side) => (
              <div key={side} className="flex flex-col gap-1">
                <span className="text-xs text-gray-400">{t(side === 'white' ? 'profile.asWhite' : 'profile.asBlack')}</span>
                <OutcomeBar record={stats[side]} />
                <RecordLine record={stats[side]} />
              </div>
            ))}
          </Card>

          <Card title={stats.rating ? `${t('profile.ratingChart')} · ${timeClassLabel(stats.rating.timeClass)}` : t('profile.ratingChart')}>
            {stats.rating ? <RatingChart points={stats.rating.points} /> : <p className="text-sm text-gray-500">—</p>}
            <div className="flex flex-col gap-1">
              {stats.byTimeClass.map(({ timeClass: tc, record, rating, ratingChange }) => (
                <div key={tc} className="flex items-center gap-2 text-sm">
                  <span className="text-gray-300 w-24 truncate">{timeClassLabel(tc)}</span>
                  <span className="text-white font-semibold tabular-nums">{rating ?? '—'}</span>
                  {ratingChange !== undefined && (
                    <span className="text-gray-400 tabular-nums text-xs">({signed(ratingChange)})</span>
                  )}
                  <span className="ml-auto text-gray-400 tabular-nums text-xs">
                    {record.total} {t('profile.gamesShort')} · {record.score.toFixed(0)}%
                  </span>
                </div>
              ))}
            </div>
          </Card>

          <Card title={t(stats.activityUnit === 'week' ? 'profile.activityWeeks' : 'profile.activityMonths')}>
            <ActivityChart buckets={stats.activity} unit={stats.activityUnit} />
          </Card>

          {(['white', 'black'] as const).map((side) => (
            <Card key={side} title={`${t('profile.openings')} · ${t(side === 'white' ? 'profile.asWhite' : 'profile.asBlack')}`}>
              {stats.openings[side].length === 0 ? (
                <p className="text-sm text-gray-500">—</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-xs text-gray-500">
                      <th className="text-left font-normal pb-1">{t('profile.opening')}</th>
                      <th className="text-right font-normal pb-1 w-10">{t('profile.gamesShort')}</th>
                      <th className="font-normal pb-1 w-20" />
                      <th className="text-right font-normal pb-1 w-10">%</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.openings[side].map((opening) => (
                      <tr key={opening.family} title={`${opening.win} / ${opening.draw} / ${opening.loss}`}>
                        <td className="py-0.5 pr-2 text-gray-200 truncate max-w-0">{opening.family}</td>
                        <td className="py-0.5 text-right text-gray-300 tabular-nums">{opening.total}</td>
                        <td className="py-0.5 pl-2">
                          <OutcomeBar record={opening} />
                        </td>
                        <td className="py-0.5 text-right text-white tabular-nums">{opening.score.toFixed(0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          ))}

          <Card title={t('profile.terminations')}>
            {(['win', 'loss'] as const).map((outcome) => {
              const list = stats.terminations[outcome];
              const total = list.reduce((sum, [, n]) => sum + n, 0);
              return (
                <div key={outcome} className="flex flex-col gap-1">
                  <span className="text-xs text-gray-400">{t(outcome === 'win' ? 'profile.inWins' : 'profile.inLosses')}</span>
                  {list.length === 0 && <span className="text-sm text-gray-500">—</span>}
                  {list.map(([termination, count]) => (
                    <div key={termination} className="flex items-center gap-2 text-sm">
                      <span className="text-gray-300 w-28 truncate">{t(TERMINATION_KEYS[termination])}</span>
                      <div className="flex-1 h-2 bg-gray-900 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${(count / total) * 100}%`, backgroundColor: OUTCOME_COLORS[outcome] }}
                        />
                      </div>
                      <span className="shrink-0 min-w-20 text-right text-gray-200 tabular-nums whitespace-nowrap">
                        {count} <span className="text-gray-500 text-xs">{Math.round((count / total) * 100)}%</span>
                      </span>
                    </div>
                  ))}
                </div>
              );
            })}
          </Card>

          <Card title={t('profile.opponents')}>
            {([
              ['profile.weaker', stats.opponents.weaker],
              ['profile.equal', stats.opponents.equal],
              ['profile.stronger', stats.opponents.stronger],
            ] as const).map(([key, record]) => (
              <div key={key} className="flex flex-col gap-1">
                <span className="text-xs text-gray-400">
                  {t(key)} · {record.total} {t('profile.gamesShort')}
                </span>
                <OutcomeBar record={record} />
                <RecordLine record={record} />
              </div>
            ))}
            <Stat
              label={t('profile.avgOpponent')}
              value={stats.opponents.averageRating === null ? '—' : stats.opponents.averageRating.toFixed(0)}
            />
            {stats.opponents.bestWin && (
              <button
                onClick={() => openGame(stats.opponents.bestWin!)}
                className="flex items-baseline justify-between gap-2 text-sm text-left hover:bg-gray-700 rounded -mx-1 px-1"
              >
                <span className="text-gray-400 shrink-0">{t('profile.bestWin')}</span>
                <span className="text-white font-semibold truncate">
                  {stats.opponents.bestWin.opponentName} ({stats.opponents.bestWin.opponentRating})
                </span>
              </button>
            )}
          </Card>

          <Card title={t('profile.streaksAndLength')}>
            <Stat label={t('profile.longestWin')} value={stats.streaks.longestWin} />
            <Stat label={t('profile.longestLoss')} value={stats.streaks.longestLoss} />
            {stats.streaks.current && (
              <Stat
                label={t('profile.currentStreak')}
                value={`${stats.streaks.current.length} · ${t(OUTCOME_KEYS[stats.streaks.current.outcome])}`}
              />
            )}
            <div className="border-t border-gray-700 my-1" />
            <Stat label={t('profile.avgMoves')} value={formatMoves(stats.length.all)} />
            <Stat label={t('profile.inWins')} value={formatMoves(stats.length.win)} />
            <Stat label={t('profile.inLosses')} value={formatMoves(stats.length.loss)} />
          </Card>

          <Card title={t('profile.recentGames')} className="md:col-span-2 xl:col-span-3">
            <div className="flex flex-col">
              {games.slice(0, RECENT_GAMES).map((g, i) => (
                <button
                  key={i}
                  onClick={() => openGame(g)}
                  title={t('profile.openOnBoard')}
                  className="flex items-center gap-3 px-2 py-1.5 rounded text-sm text-left hover:bg-gray-700 transition-colors"
                >
                  <span
                    className="w-20 shrink-0 text-center text-xs font-semibold rounded px-1.5 py-0.5 text-gray-900 whitespace-nowrap overflow-hidden text-ellipsis"
                    style={{ backgroundColor: OUTCOME_COLORS[g.outcome] }}
                  >
                    {t(OUTCOME_KEYS[g.outcome])}
                  </span>
                  <span
                    className={`w-3 h-3 shrink-0 rounded-sm border border-gray-500 ${g.color === 'w' ? 'bg-gray-100' : 'bg-gray-950'}`}
                    aria-label={t(g.color === 'w' ? 'player.white' : 'player.black')}
                  />
                  <span className="text-white truncate min-w-0 flex-1">
                    {g.opponentName}
                    {g.opponentRating !== undefined && <span className="text-gray-400"> ({g.opponentRating})</span>}
                  </span>
                  <span className="hidden sm:block text-gray-400 truncate flex-1 min-w-0">{g.opening?.family ?? ''}</span>
                  <span className="text-gray-500 text-xs shrink-0 w-16 text-right">
                    {g.game.timeClass ? timeClassLabel(g.game.timeClass) : ''}
                  </span>
                  <span className="text-gray-500 text-xs shrink-0 w-16 text-right">
                    {g.game.endTime
                      ? new Date(g.game.endTime).toLocaleDateString(getLocale(), { month: 'short', day: 'numeric' })
                      : ''}
                  </span>
                </button>
              ))}
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
