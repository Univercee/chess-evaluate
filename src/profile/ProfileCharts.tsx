import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { getLocale, t, useLanguage } from '../i18n';
import { Theme, useTheme } from '../theme';
import { Record3, RatingPoint } from './stats';

/** Win / draw / loss: semantic colors (always shown with their numbers, never color alone) */
export const OUTCOME_COLORS = { win: '#81b64c', draw: '#9ca3af', loss: '#e05a52' };

/**
 * The charts' colors per theme: SVG attributes, which take no CSS variables, so they follow the theme
 * through useTheme. The series, the grid, the axis labels (≥4.5:1 on the cards), the tooltip's cursor and
 * the ring around the active dot (the card's color)
 */
const CHART_COLORS: Record<Theme, { series: string; grid: string; tick: string; cursor: string; dotRing: string; barCursor: string }> = {
  dark: { series: '#60a5fa', grid: '#374151', tick: '#9ca3af', cursor: '#6b7280', dotRing: '#1f2937', barCursor: 'rgba(255,255,255,0.05)' },
  light: { series: '#1f6fb5', grid: '#d9d2c3', tick: '#3d4655', cursor: '#b3ab9b', dotRing: '#fbfaf6', barCursor: 'rgba(11,15,23,0.05)' },
};

function useChartColors() {
  const colors = CHART_COLORS[useTheme().theme];
  return { ...colors, axisTick: { fill: colors.tick, fontSize: 12 } };
}

const formatDate = (time: number, withYear = false) =>
  new Date(time).toLocaleDateString(getLocale(), { month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}) });

/**
 * Horizontal W/D/L bar with 2px gaps between segments; the numbers are shown next to it by the caller
 */
export function OutcomeBar({ record, className = '' }: { record: Record3; className?: string }) {
  if (!record.total) return <div className={`h-2 rounded-full bg-gray-700 ${className}`} />;
  return (
    <div className={`flex gap-0.5 h-2 ${className}`} role="img" aria-label={`${record.win} / ${record.draw} / ${record.loss}`}>
      {(['win', 'draw', 'loss'] as const).map((outcome) =>
        record[outcome] ? (
          <div
            key={outcome}
            className="first:rounded-l-full last:rounded-r-full"
            style={{ flexGrow: record[outcome], backgroundColor: OUTCOME_COLORS[outcome] }}
          />
        ) : null
      )}
    </div>
  );
}

/** Dark tooltip box shared by the charts */
function TooltipBox({ title, value }: { title: string; value: string }) {
  return (
    <div className="rounded-md bg-gray-900 border border-gray-700 px-2 py-1 text-xs shadow-lg">
      <div className="text-gray-400">{title}</div>
      <div className="text-white font-semibold tabular-nums">{value}</div>
    </div>
  );
}

/** Rating after each game, one time class: a single 2px line with a crosshair tooltip */
export function RatingChart({ points }: { points: RatingPoint[] }) {
  useLanguage();
  const colors = useChartColors();
  const ratings = points.map((p) => p.rating);
  const min = Math.min(...ratings);
  const max = Math.max(...ratings);
  const pad = Math.max(20, Math.round((max - min) * 0.1));
  const data = points.map((p, i) => ({ ...p, index: i }));

  return (
    <ResponsiveContainer width="100%" height={200}>
      <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" vertical={false} />
        <XAxis
          dataKey="index"
          type="number"
          domain={[0, data.length - 1]}
          tick={colors.axisTick}
          tickLine={false}
          axisLine={{ stroke: colors.grid }}
          tickFormatter={(i: number) => (data[i] ? formatDate(data[i].time) : '')}
          minTickGap={32}
        />
        <YAxis
          domain={[min - pad, max + pad]}
          tick={colors.axisTick}
          tickLine={false}
          axisLine={false}
          width={44}
          allowDecimals={false}
        />
        <Tooltip
          cursor={{ stroke: colors.cursor, strokeWidth: 1 }}
          content={({ active, payload }) => {
            const point = active && payload?.[0]?.payload;
            return point ? <TooltipBox title={formatDate(point.time, true)} value={String(point.rating)} /> : null;
          }}
        />
        <Line
          type="monotone"
          dataKey="rating"
          stroke={colors.series}
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 4, stroke: colors.dotRing, strokeWidth: 2 }}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

/** Games per week or month: single-series bars with rounded tops and a per-bar tooltip */
export function ActivityChart({ buckets, unit }: { buckets: { start: number; games: number }[]; unit: 'week' | 'month' }) {
  useLanguage();
  const colors = useChartColors();
  const label = (start: number) =>
    unit === 'month'
      ? new Date(start).toLocaleDateString(getLocale(), { month: 'short' })
      : formatDate(start);

  return (
    <ResponsiveContainer width="100%" height={160}>
      <BarChart data={buckets} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="start" tick={colors.axisTick} tickLine={false} axisLine={{ stroke: colors.grid }} tickFormatter={label} minTickGap={16} />
        <YAxis tick={colors.axisTick} tickLine={false} axisLine={false} width={32} allowDecimals={false} />
        <Tooltip
          cursor={{ fill: colors.barCursor }}
          content={({ active, payload }) => {
            const bucket = active && payload?.[0]?.payload;
            if (!bucket) return null;
            const title = unit === 'month'
              ? new Date(bucket.start).toLocaleDateString(getLocale(), { month: 'long', year: 'numeric' })
              : `${t('profile.weekOf')} ${formatDate(bucket.start, true)}`;
            return <TooltipBox title={title} value={`${bucket.games} ${t('profile.gamesShort')}`} />;
          }}
        />
        <Bar dataKey="games" fill={colors.series} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
