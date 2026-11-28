import { useCallback, useEffect, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Stats } from '../../src/metrika';
import { api } from './api';

const PERIODS = [7, 30, 90] as const;
/** Two series in a fixed order: visitors, page views */
const SERIES = [
  { key: 'users', label: 'Посетители', color: '#60a5fa' },
  { key: 'pageviews', label: 'Просмотры', color: '#f59e0b' },
] as const;
const GRID = '#374151';
const AXIS_TICK = { fill: '#9ca3af', fontSize: 12 };

const formatNumber = (n: number) => n.toLocaleString('ru-RU');
const formatDay = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });

function TopList({ title, rows }: { title: string; rows: { name: string; value: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className="bg-gray-800 rounded-lg p-4 flex flex-col gap-2 min-w-0">
      <h2 className="text-base font-semibold text-white">{title}</h2>
      {rows.length === 0 && <p className="text-sm text-gray-500">Нет данных</p>}
      {rows.map((row) => (
        <div key={row.name} className="flex items-center gap-2 text-sm">
          <span className="w-40 truncate text-gray-300" title={row.name}>
            {row.name}
          </span>
          <div className="flex-1 h-2 bg-gray-900 rounded-full overflow-hidden">
            <div className="h-full bg-sky-500 rounded-full" style={{ width: `${(row.value / max) * 100}%` }} />
          </div>
          <span className="w-16 text-right tabular-nums text-gray-200">{formatNumber(row.value)}</span>
        </div>
      ))}
    </section>
  );
}

export function StatsPage() {
  const [days, setDays] = useState<(typeof PERIODS)[number]>(30);
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [goalsMessage, setGoalsMessage] = useState<string | null>(null);

  const load = useCallback(
    (refresh = false) => {
      setLoading(true);
      setError(null);
      api<Stats>(`/api/admin/stats?days=${days}${refresh ? '&refresh=1' : ''}`)
        .then(setStats)
        .catch((err) => {
          setStats(null);
          setError(err instanceof Error ? err.message : String(err));
        })
        .finally(() => setLoading(false));
    },
    [days]
  );
  useEffect(() => load(), [load]);

  const createGoals = async () => {
    setGoalsMessage(null);
    try {
      const { created } = await api<{ created: string[] }>('/api/admin/metrika/goals', { method: 'POST' });
      setGoalsMessage(created.length ? `Созданы цели: ${created.join(', ')}` : 'Все цели уже есть в счётчике.');
      load(true);
    } catch (err) {
      setGoalsMessage(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1 p-1 bg-gray-800 rounded-md">
          {PERIODS.map((p) => (
            <button
              key={p}
              onClick={() => setDays(p)}
              className={`px-3 py-1 rounded text-sm ${days === p ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white'}`}
            >
              {p} дней
            </button>
          ))}
        </div>
        <button onClick={() => load(true)} disabled={loading} className="px-3 py-1.5 rounded-md bg-gray-700 hover:bg-gray-600 disabled:opacity-40 text-sm">
          {loading ? 'Загрузка…' : 'Обновить'}
        </button>
        {stats && (
          <>
            <span className="text-xs text-gray-500">Данные на {new Date(stats.fetchedAt).toLocaleTimeString('ru-RU')} (кэш 10 минут)</span>
            <a
              href={`https://metrika.yandex.ru/dashboard?id=${stats.counter}`}
              target="_blank"
              rel="noreferrer"
              className="ml-auto text-sm text-sky-400 hover:underline"
            >
              Открыть в Метрике
            </a>
          </>
        )}
      </div>

      {error && (
        <div className="bg-red-900/30 border border-red-800 rounded-lg p-4 text-sm text-red-200">
          {error}
        </div>
      )}

      {stats && (
        <>
          <div className="grid grid-cols-3 gap-4">
            {[
              ['Визиты', stats.totals.visits],
              ['Посетители', stats.totals.users],
              ['Просмотры', stats.totals.pageviews],
            ].map(([label, value]) => (
              <div key={label} className="bg-gray-800 rounded-lg p-4">
                <div className="text-sm text-gray-400">{label}</div>
                <div className="text-3xl font-bold text-white tabular-nums">{formatNumber(value as number)}</div>
              </div>
            ))}
          </div>

          <section className="bg-gray-800 rounded-lg p-4">
            <h2 className="text-base font-semibold text-white mb-2">По дням</h2>
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={stats.byDay} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid stroke={GRID} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="date" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: GRID }} tickFormatter={formatDay} minTickGap={24} />
                <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={44} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ background: '#111827', border: '1px solid #374151', borderRadius: 6 }}
                  labelStyle={{ color: '#9ca3af' }}
                  labelFormatter={(date) => formatDay(String(date))}
                  formatter={(value, name) => [formatNumber(Number(value)), SERIES.find((s) => s.key === name)?.label ?? name]}
                />
                <Legend formatter={(key) => <span className="text-gray-300">{SERIES.find((s) => s.key === key)?.label ?? key}</span>} />
                {SERIES.map((s) => (
                  <Line key={s.key} type="monotone" dataKey={s.key} stroke={s.color} strokeWidth={2} dot={false} isAnimationActive={false} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </section>

          <div className="grid md:grid-cols-2 gap-4">
            <TopList title="Страницы (просмотры)" rows={stats.pages} />
            <TopList title="Источники (визиты)" rows={stats.sources} />
            <TopList title="Языки браузера (визиты)" rows={stats.languages} />
            <TopList title="Устройства (визиты)" rows={stats.devices} />
          </div>

          <section className="bg-gray-800 rounded-lg p-4 flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-base font-semibold text-white">Цели (достижения)</h2>
              <button onClick={createGoals} className="ml-auto px-3 py-1.5 rounded-md bg-gray-700 hover:bg-gray-600 text-sm">
                Создать цели
              </button>
            </div>
            {goalsMessage && <p className="text-sm text-gray-300">{goalsMessage}</p>}
            <table className="text-sm">
              <tbody>
                {stats.goals.map((goal) => (
                  <tr key={goal.id}>
                    <td className="py-1 pr-4 text-gray-300">{goal.name}</td>
                    <td className="py-1 pr-4 text-gray-500 font-mono text-xs">{goal.id}</td>
                    <td className="py-1 text-right tabular-nums text-white">
                      {goal.reaches === null ? <span className="text-gray-500">нет в счётчике</span> : formatNumber(goal.reaches)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
