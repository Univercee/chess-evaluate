import { parseClocks } from '../importers/clocks';
import { playerColor } from '../importers/prepareGame';
import { ImportedGameData, OpeningInfo, Termination } from '../importers/types';
import { detectOpening, OpeningBook } from '../openings/book';

export type Outcome = 'win' | 'draw' | 'loss';

/** One of the player's games, from their side */
export interface PlayerGame {
  game: ImportedGameData;
  color: 'w' | 'b';
  outcome: Outcome;
  rating?: number;
  opponentName: string;
  opponentRating?: number;
  /** Full moves */
  moves: number;
  /** From the moves with the opening book; the platform's own name when the book has none */
  opening?: OpeningInfo;
}

export interface Record3 {
  win: number;
  draw: number;
  loss: number;
  total: number;
  /** Points scored, 0-100 (draw = half) */
  score: number;
}

export interface OpeningStats extends Record3 {
  family: string;
}

export interface RatingPoint {
  time: number;
  rating: number;
}

export interface ProfileStats {
  overall: Record3;
  white: Record3;
  black: Record3;
  byTimeClass: { timeClass: string; record: Record3; rating?: number; ratingChange?: number }[];
  /** Rating over time, for the selected time class (or the most played one with "all") */
  rating: { timeClass: string; points: RatingPoint[] } | null;
  activity: { start: number; games: number }[];
  activityUnit: 'week' | 'month';
  openings: { white: OpeningStats[]; black: OpeningStats[] };
  /** How wins and losses ended, most common first */
  terminations: { win: [Termination, number][]; loss: [Termination, number][] };
  opponents: {
    weaker: Record3;
    equal: Record3;
    stronger: Record3;
    averageRating: number | null;
    bestWin: PlayerGame | null;
  };
  streaks: { longestWin: number; longestLoss: number; current: { outcome: Outcome; length: number } | null };
  length: { win: number | null; loss: number | null; all: number | null };
}

/** Rating difference within which an opponent counts as equal */
const EQUAL_RATING = 100;
const TOP_OPENINGS = 8;

/** Full moves of a game: from its clock comments, otherwise from the move numbers in the PGN */
function countMoves(pgn: string): number {
  const clocks = parseClocks(pgn);
  if (clocks) return Math.ceil(clocks.afterPly.length / 2);
  const movetext = pgn.replace(/^\s*(\[[^\]]*\]\s*)+/, '').replace(/\{[^}]*\}/g, '');
  const numbers = movetext.match(/(\d+)\.(?!\.)/g);
  return numbers ? Number(numbers[numbers.length - 1].slice(0, -1)) : 0;
}

/** The player's games with a known result, newest first; openings from `book` when given */
export function toPlayerGames(games: ImportedGameData[], username: string, book: OpeningBook | null): PlayerGame[] {
  const result: PlayerGame[] = [];
  for (const game of games) {
    const color = playerColor(game, username);
    if (!color || game.winner === undefined) continue;
    const me = color === 'w' ? game.white : game.black;
    const opponent = color === 'w' ? game.black : game.white;
    result.push({
      game,
      color,
      outcome: game.winner === null ? 'draw' : game.winner === color ? 'win' : 'loss',
      rating: me.rating,
      opponentName: opponent.username ?? opponent.name ?? '?',
      opponentRating: opponent.rating,
      moves: countMoves(game.pgn),
      opening: (book && detectOpening(book, game.pgn)) || game.opening,
    });
  }
  return result;
}

function record(games: PlayerGame[]): Record3 {
  const r = { win: 0, draw: 0, loss: 0, total: games.length, score: 0 };
  for (const g of games) r[g.outcome]++;
  r.score = r.total ? ((r.win + r.draw / 2) / r.total) * 100 : 0;
  return r;
}

function average(values: number[]): number | null {
  return values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null;
}

/** Ascending rating points of one time class */
function ratingPoints(games: PlayerGame[], timeClass: string): RatingPoint[] {
  return games
    .filter((g) => g.game.timeClass === timeClass && g.rating !== undefined && g.game.endTime)
    .map((g) => ({ time: g.game.endTime!, rating: g.rating! }))
    .sort((a, b) => a.time - b.time);
}

function startOfWeek(time: number) {
  const date = new Date(time);
  date.setHours(0, 0, 0, 0);
  // Weeks start on Monday
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return date.getTime();
}

function startOfMonth(time: number) {
  const date = new Date(time);
  return new Date(date.getFullYear(), date.getMonth(), 1).getTime();
}

function activity(games: PlayerGame[], months: number) {
  const unit: 'week' | 'month' = months <= 3 ? 'week' : 'month';
  const bucket = unit === 'week' ? startOfWeek : startOfMonth;
  // Every bucket of the period, including empty ones
  const since = new Date();
  since.setMonth(since.getMonth() - months);
  const counts = new Map<number, number>();
  for (let t = bucket(since.getTime()); t <= Date.now(); ) {
    counts.set(t, 0);
    const next = new Date(t);
    if (unit === 'week') next.setDate(next.getDate() + 7);
    else next.setMonth(next.getMonth() + 1);
    t = next.getTime();
  }
  for (const g of games) {
    if (!g.game.endTime) continue;
    const key = bucket(g.game.endTime);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return {
    unit,
    buckets: [...counts.entries()].sort((a, b) => a[0] - b[0]).map(([start, count]) => ({ start, games: count })),
  };
}

function openings(games: PlayerGame[]): OpeningStats[] {
  const groups = new Map<string, PlayerGame[]>();
  for (const g of games) {
    const family = g.opening?.family;
    if (!family) continue;
    const list = groups.get(family);
    if (list) list.push(g);
    else groups.set(family, [g]);
  }
  return [...groups.entries()]
    .map(([family, list]) => ({ family, ...record(list) }))
    .sort((a, b) => b.total - a.total)
    .slice(0, TOP_OPENINGS);
}

function terminationCounts(games: PlayerGame[]): [Termination, number][] {
  const counts = new Map<Termination, number>();
  for (const g of games) {
    const termination = g.game.termination ?? 'other';
    counts.set(termination, (counts.get(termination) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

function streaks(games: PlayerGame[]) {
  // Oldest first
  const ordered = [...games].sort((a, b) => (a.game.endTime ?? 0) - (b.game.endTime ?? 0));
  let longestWin = 0;
  let longestLoss = 0;
  let outcome: Outcome | null = null;
  let length = 0;
  for (const g of ordered) {
    length = g.outcome === outcome ? length + 1 : 1;
    outcome = g.outcome;
    if (outcome === 'win') longestWin = Math.max(longestWin, length);
    if (outcome === 'loss') longestLoss = Math.max(longestLoss, length);
  }
  return { longestWin, longestLoss, current: outcome ? { outcome, length } : null };
}

/** Statistics of the player's games (already filtered by time class when one is selected) */
export function computeStats(games: PlayerGame[], months: number, timeClass: string | null): ProfileStats {
  // Time classes, most played first
  const classes = [...new Set(games.map((g) => g.game.timeClass ?? 'other'))]
    .map((tc) => ({ tc, list: games.filter((g) => (g.game.timeClass ?? 'other') === tc) }))
    .sort((a, b) => b.list.length - a.list.length);

  const byTimeClass = classes.map(({ tc, list }) => {
    const points = ratingPoints(list, tc);
    return {
      timeClass: tc,
      record: record(list),
      rating: points[points.length - 1]?.rating,
      ratingChange: points.length > 1 ? points[points.length - 1].rating - points[0].rating : undefined,
    };
  });

  const ratingClass = timeClass ?? classes[0]?.tc ?? null;
  const points = ratingClass ? ratingPoints(games, ratingClass) : [];

  const rated = games.filter((g) => g.rating !== undefined && g.opponentRating !== undefined);
  const diff = (g: PlayerGame) => g.opponentRating! - g.rating!;
  const wins = games.filter((g) => g.outcome === 'win');
  const losses = games.filter((g) => g.outcome === 'loss');
  const bestWin = wins
    .filter((g) => g.opponentRating !== undefined)
    .reduce<PlayerGame | null>((best, g) => (!best || g.opponentRating! > best.opponentRating! ? g : best), null);

  const { unit, buckets } = activity(games, months);

  return {
    overall: record(games),
    white: record(games.filter((g) => g.color === 'w')),
    black: record(games.filter((g) => g.color === 'b')),
    byTimeClass,
    rating: ratingClass && points.length > 1 ? { timeClass: ratingClass, points } : null,
    activity: buckets,
    activityUnit: unit,
    openings: {
      white: openings(games.filter((g) => g.color === 'w')),
      black: openings(games.filter((g) => g.color === 'b')),
    },
    terminations: { win: terminationCounts(wins), loss: terminationCounts(losses) },
    opponents: {
      weaker: record(rated.filter((g) => diff(g) <= -EQUAL_RATING)),
      equal: record(rated.filter((g) => Math.abs(diff(g)) < EQUAL_RATING)),
      stronger: record(rated.filter((g) => diff(g) >= EQUAL_RATING)),
      averageRating: average(games.flatMap((g) => (g.opponentRating === undefined ? [] : [g.opponentRating]))),
      bestWin,
    },
    streaks: streaks(games),
    length: {
      win: average(wins.map((g) => g.moves)),
      loss: average(losses.map((g) => g.moves)),
      all: average(games.map((g) => g.moves)),
    },
  };
}
