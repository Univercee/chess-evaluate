import type { Db } from './db.js';

/**
 * Yandex Metrica: statistics for the admin panel from the Reporting API, and the site's goals
 * created through the Management API. The OAuth token stays on the server; responses are cached
 * for CACHE_MS so the dashboard doesn't use up the API quota.
 */
const API = 'https://api-metrika.yandex.net';
const CACHE_MS = 10 * 60 * 1000;

/** JavaScript-event goals the site sends (src/analytics.ts), with their names in the counter */
export const GOALS: { id: string; name: string }[] = [
  { id: 'import', name: 'Импорт партии' },
  { id: 'review_start', name: 'Разбор: запуск' },
  { id: 'review_done', name: 'Разбор: завершён' },
  { id: 'play_start', name: 'Игра: начата' },
  { id: 'play_end', name: 'Игра: окончена' },
  { id: 'profile_collect', name: 'Профиль: сбор статистики' },
  { id: 'language', name: 'Смена языка' },
  { id: 'motion_choice', name: 'Анимации: выбор при уменьшении движения' },
  { id: 'fx_choice', name: 'Анимации: выбор анимации для фигур' },
];

export class MetrikaError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

async function metrika(token: string, path: string, init: RequestInit = {}) {
  if (!token) throw new MetrikaError('На сервере не задан YANDEX_METRIKA_TOKEN', 503);
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `OAuth ${token}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    const reason =
      response.status === 401 || response.status === 403
        ? 'токен недействителен или у него нет доступа к этому счётчику'
        : body?.message ?? `HTTP ${response.status}`;
    // 502: the upstream API failed (our own request was fine)
    throw new MetrikaError(`Яндекс.Метрика: ${reason}`, 502);
  }
  return response.json();
}

interface Report {
  data: { dimensions: { name: string | null }[]; metrics: number[] }[];
  totals: number[];
}

function report(token: string, counter: string, params: Record<string, string>) {
  // lang=ru: dimension names (traffic sources, devices) in Russian, as the admin panel is
  const query = new URLSearchParams({ ids: counter, accuracy: 'full', lang: 'ru', ...params });
  return metrika(token, `/stat/v1/data?${query}`) as Promise<Report>;
}

interface CounterGoal {
  id: number;
  name: string;
  type: string;
  conditions?: { type: string; url: string }[];
}

async function counterGoals(token: string, counter: string) {
  const data = (await metrika(token, `/management/v1/counter/${counter}/goals`)) as { goals: CounterGoal[] };
  // Our goals are JavaScript-event goals ("action") whose identifier is the condition url
  const byIdentifier = new Map<string, number>();
  for (const goal of data.goals) {
    const identifier = goal.type === 'action' ? goal.conditions?.[0]?.url : undefined;
    if (identifier) byIdentifier.set(identifier, goal.id);
  }
  return byIdentifier;
}

/** Create the site's goals missing in the counter; returns the identifiers it created */
export async function ensureGoals(token: string, counter: string) {
  const existing = await counterGoals(token, counter);
  const created: string[] = [];
  for (const goal of GOALS) {
    if (existing.has(goal.id)) continue;
    await metrika(token, `/management/v1/counter/${counter}/goals`, {
      method: 'POST',
      body: JSON.stringify({ goal: { name: goal.name, type: 'action', conditions: [{ type: 'exact', url: goal.id }] } }),
    });
    created.push(goal.id);
  }
  return created;
}

export interface Stats {
  counter: string;
  days: number;
  totals: { visits: number; users: number; pageviews: number };
  byDay: { date: string; visits: number; users: number; pageviews: number }[];
  pages: { name: string; value: number }[];
  sources: { name: string; value: number }[];
  languages: { name: string; value: number }[];
  devices: { name: string; value: number }[];
  goals: { id: string; name: string; reaches: number | null }[];
  fetchedAt: number;
}

const top = (r: Report) => r.data.map((row) => ({ name: row.dimensions[0]?.name ?? '—', value: row.metrics[0] }));

async function fetchStats(token: string, counter: string, days: number): Promise<Stats> {
  const period = { date1: `${days - 1}daysAgo`, date2: 'today' };
  const [daily, pages, sources, languages, devices, goalIds] = await Promise.all([
    report(token, counter, {
      ...period,
      metrics: 'ym:s:visits,ym:s:users,ym:s:pageviews',
      dimensions: 'ym:s:date',
      sort: 'ym:s:date',
      limit: '400',
    }),
    report(token, counter, { ...period, metrics: 'ym:pv:pageviews', dimensions: 'ym:pv:URLPath', sort: '-ym:pv:pageviews', limit: '10' }),
    report(token, counter, { ...period, metrics: 'ym:s:visits', dimensions: 'ym:s:lastTrafficSource', sort: '-ym:s:visits', limit: '10' }),
    report(token, counter, { ...period, metrics: 'ym:s:visits', dimensions: 'ym:s:browserLanguage', sort: '-ym:s:visits', limit: '10' }),
    report(token, counter, { ...period, metrics: 'ym:s:visits', dimensions: 'ym:s:deviceCategory', sort: '-ym:s:visits', limit: '10' }),
    counterGoals(token, counter),
  ]);

  // Goal reaches: one metric per goal that exists in the counter
  const present = GOALS.filter((goal) => goalIds.has(goal.id));
  let reaches = new Map<string, number>();
  if (present.length) {
    const goalReport = await report(token, counter, {
      ...period,
      metrics: present.map((goal) => `ym:s:goal${goalIds.get(goal.id)}reaches`).join(','),
    });
    reaches = new Map(present.map((goal, i) => [goal.id, goalReport.totals[i] ?? 0]));
  }

  return {
    counter,
    days,
    totals: { visits: daily.totals[0] ?? 0, users: daily.totals[1] ?? 0, pageviews: daily.totals[2] ?? 0 },
    byDay: daily.data.map((row) => ({
      date: row.dimensions[0]?.name ?? '',
      visits: row.metrics[0],
      users: row.metrics[1],
      pageviews: row.metrics[2],
    })),
    pages: top(pages),
    sources: top(sources),
    languages: top(languages),
    devices: top(devices),
    goals: GOALS.map((goal) => ({ ...goal, reaches: reaches.get(goal.id) ?? null })),
    fetchedAt: Date.now(),
  };
}

/** Statistics for the last `days` days, from the cache when fresh */
export async function getStats(db: Db, token: string, counter: string, days: number, refresh = false): Promise<Stats> {
  const key = `${counter}:${days}`;
  if (!refresh) {
    const cached = db.prepare('SELECT json, fetched_at FROM stats_cache WHERE query = ?').get(key) as
      | { json: string; fetched_at: number }
      | undefined;
    if (cached && Date.now() - cached.fetched_at < CACHE_MS) return JSON.parse(cached.json) as Stats;
  }
  const stats = await fetchStats(token, counter, days);
  db.prepare(
    'INSERT INTO stats_cache (query, json, fetched_at) VALUES (?, ?, ?) ON CONFLICT(query) DO UPDATE SET json = excluded.json, fetched_at = excluded.fetched_at'
  ).run(key, JSON.stringify(stats), stats.fetchedAt);
  return stats;
}
