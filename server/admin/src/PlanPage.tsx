import { ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import type { CellNumbers, Channel, PlanCell, PlanItem, PlanStats, Rubric } from '../../src/plan';
import { api } from './api';

/**
 * The content plan: one row per post (dev log, games, animations…), a column per channel. A cell's
 * color says where it stands: planned, overdue (its day has passed), published (with the network's
 * numbers), not planned; cancelled posts are dimmed. Publications from the Social tab linked to a
 * post fill its cells; Boosty and Patreon are marked here by hand.
 */

/** The columns, as the server has them (src/plan.ts CHANNELS) */
const CHANNELS: Channel[] = ['youtube', 'shorts', 'tiktok', 'instagram', 'vk', 'telegram', 'boosty', 'patreon'];
const CHANNEL_LABELS: Record<Channel, string> = {
  youtube: 'YouTube',
  shorts: 'Shorts',
  tiktok: 'TikTok',
  instagram: 'Instagram',
  vk: 'ВКонтакте',
  telegram: 'Telegram',
  boosty: 'Boosty',
  patreon: 'Patreon',
};
/** Channels the Social tab publishes to (the others are marked by hand) */
const AUTO: Channel[] = ['youtube', 'shorts', 'tiktok', 'instagram', 'vk', 'telegram'];
/** Telegram's Bot API gives no numbers: typed in like Boosty's */
const MANUAL_NUMBERS: Channel[] = ['telegram', 'boosty', 'patreon'];
/** Why a channel's numbers aren't fetched (shown in its card) */
const NO_STATS: Partial<Record<Channel, string>> = {
  boosty: 'Нет данных о статистике: у Boosty нет API, цифры можно внести вручную',
  patreon: 'Нет данных о статистике: Patreon не отдаёт просмотры и лайки через API, цифры можно внести вручную',
  telegram: 'Нет данных о статистике: Telegram не даёт боту просмотры постов, цифры можно внести вручную',
};

const RUBRICS: Rubric[] = ['devlog', 'game', 'animation', 'other'];
const RUBRIC_LABELS: Record<Rubric, string> = { devlog: 'Dev log', game: 'Партия', animation: 'Анимация', other: 'Другое' };
/** Where a new post of the rubric usually goes (posts/README.md) */
const RUBRIC_CHANNELS: Record<Rubric, Channel[]> = {
  devlog: ['telegram', 'vk', 'boosty', 'patreon'],
  game: ['boosty', 'patreon', 'shorts', 'tiktok', 'instagram', 'vk'],
  animation: ['shorts', 'tiktok', 'instagram', 'vk', 'boosty', 'patreon'],
  other: [],
};

const STATE_STYLES: Record<PlanCell['state'], { cell: string; label: string }> = {
  planned: { cell: 'bg-sky-900/60 border-sky-700 text-sky-100', label: 'Запланирован' },
  overdue: { cell: 'bg-red-900/60 border-red-700 text-red-100', label: 'Просрочен' },
  published: { cell: 'bg-emerald-900/60 border-emerald-700 text-emerald-100', label: 'Выпущен' },
  cancelled: { cell: 'bg-gray-700/50 border-gray-600 border-dashed text-gray-400 line-through', label: 'Отменён' },
  none: { cell: 'bg-gray-900/70 border-gray-900 text-gray-600', label: 'Не планируется' },
};

const PENDING_LABELS: Record<string, string> = {
  scheduled: 'в очереди',
  publishing: 'публикуется',
  processing: 'обрабатывается',
  failed: 'ошибка публикации',
};

const field = 'w-full px-3 py-2 bg-gray-900 border border-gray-700 rounded-md text-white outline-none focus:border-gray-500';
const inline = field.replace('w-full ', '');
const button = 'px-3 py-1.5 rounded-md bg-gray-700 hover:bg-gray-600 disabled:opacity-40 text-sm';
const primary = 'px-4 py-2 rounded-md bg-sky-700 hover:bg-sky-600 disabled:opacity-40 text-sm font-medium text-white';

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const formatDay = (date: string | null) => (date ? new Date(`${date}T00:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }) : '—');
/** Today in the plan's zone (src/plan.ts PLAN_TIME_ZONE) */
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow' }).format(Date.now());
const dayOf = (ms: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow' }).format(ms);
function compact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}K`;
  return String(n);
}

function ErrorBox({ text }: { text: string | null }) {
  if (!text) return null;
  return <div className="bg-red-900/30 border border-red-800 rounded-md p-3 text-sm text-red-200">{text}</div>;
}

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-20 bg-black/60 flex items-start justify-center p-4 overflow-y-auto" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section role="dialog" aria-label={title} className="bg-gray-800 rounded-lg p-5 w-full max-w-lg mt-16 flex flex-col gap-4 shadow-xl">
        <div className="flex items-center">
          <h2 className="text-base font-semibold text-white">{title}</h2>
          <button className="ml-auto text-gray-400 hover:text-white text-xl leading-none" onClick={onClose} aria-label="Закрыть">
            ×
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

function Numbers({ numbers }: { numbers: CellNumbers }) {
  const parts = [
    numbers.views != null && { icon: '👁', value: numbers.views, title: 'Просмотры' },
    numbers.likes != null && { icon: '♥', value: numbers.likes, title: 'Лайки' },
    numbers.comments != null && { icon: '💬', value: numbers.comments, title: 'Комментарии' },
  ].filter(Boolean) as { icon: string; value: number; title: string }[];
  if (!parts.length) return null;
  return (
    <span className="flex flex-wrap gap-x-1.5 text-[11px] tabular-nums opacity-90">
      {parts.map((p) => (
        <span key={p.title} className="whitespace-nowrap" title={`${p.title}: ${p.value.toLocaleString('ru-RU')}`}>
          {p.icon}
          {compact(p.value)}
        </span>
      ))}
    </span>
  );
}

function Cell({ item, cell, numbers, onOpen }: { item: PlanItem; cell: PlanCell; numbers: CellNumbers | null; onOpen: () => void }) {
  const style = STATE_STYLES[cell.state];
  const tip = [
    `${CHANNEL_LABELS[cell.channel]}: ${style.label}`,
    cell.publishedAt != null && `выпущен ${formatDay(dayOf(cell.publishedAt))}${cell.source === 'panel' ? ' из вкладки «Соцсети»' : ''}`,
    cell.state !== 'published' && cell.state !== 'none' && cell.plannedDate && `план: ${formatDay(cell.plannedDate)}`,
    cell.pending && `публикация: ${PENDING_LABELS[cell.pending.status] ?? cell.pending.status}${cell.pending.error ? ` — ${cell.pending.error}` : ''}`,
    cell.state === 'published' && !numbers && NO_STATS[cell.channel] && 'нет данных о статистике',
  ]
    .filter(Boolean)
    .join('\n');
  return (
    <td className="p-0.5">
      <button
        className={`w-full h-14 rounded border px-1.5 py-1 text-left text-xs flex flex-col justify-between hover:brightness-125 ${style.cell} ${item.cancelled ? 'opacity-60' : ''}`}
        title={tip}
        aria-label={`${CHANNEL_LABELS[cell.channel]}: ${style.label}`}
        onClick={onOpen}
      >
        <span className="flex items-center gap-1">
          {cell.state === 'published' && cell.publishedAt != null ? formatDay(dayOf(cell.publishedAt)) : cell.ownDate && cell.state !== 'none' ? formatDay(cell.ownDate) : ''}
          {cell.pending && <span className={cell.pending.status === 'failed' ? 'text-amber-300' : 'opacity-70'}>{cell.pending.status === 'failed' ? '⚠' : '⏳'}</span>}
          {cell.url && <span className="ml-auto opacity-70">↗</span>}
        </span>
        {numbers && <Numbers numbers={numbers} />}
      </button>
    </td>
  );
}

// ---------------------------------------------------------------------------------------------
// Editing

function ItemDialog({ item, onClose, onSaved }: { item: PlanItem | null; onClose: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState(item?.title ?? '');
  const [rubric, setRubric] = useState<Rubric>(item?.rubric ?? 'devlog');
  const [plannedDate, setPlannedDate] = useState(item?.plannedDate ?? '');
  const [notes, setNotes] = useState(item?.notes ?? '');
  const [cancelled, setCancelled] = useState(item?.cancelled ?? false);
  const [cancelReason, setCancelReason] = useState(item?.cancelReason ?? '');
  const [channels, setChannels] = useState<Channel[]>(RUBRIC_CHANNELS.devlog);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pickRubric = (next: Rubric) => {
    setRubric(next);
    if (!item) setChannels(RUBRIC_CHANNELS[next]);
  };
  const toggle = (channel: Channel) => setChannels((all) => (all.includes(channel) ? all.filter((c) => c !== channel) : [...all, channel]));

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const body = { title, rubric, plannedDate: plannedDate || null, notes, cancelled, cancelReason };
      if (item) await api(`/api/admin/plan/${item.id}`, { method: 'PUT', body });
      else await api('/api/admin/plan', { method: 'POST', body: { ...body, channels } });
      onSaved();
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!item || !confirm(`Удалить «${item.title}» из плана? Публикации во вкладке «Соцсети» останутся.`)) return;
    setBusy(true);
    try {
      await api(`/api/admin/plan/${item.id}`, { method: 'DELETE' });
      onSaved();
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  };

  return (
    <Dialog title={item ? 'Пост' : 'Новый пост'} onClose={onClose}>
      <label className="flex flex-col gap-1 text-sm text-gray-300">
        Название
        <input className={field} value={title} onChange={(e) => setTitle(e.target.value)} autoFocus maxLength={200} />
      </label>
      <div className="flex flex-wrap gap-4">
        <label className="flex flex-col gap-1 text-sm text-gray-300">
          Рубрика
          <select className={inline} value={rubric} onChange={(e) => pickRubric(e.target.value as Rubric)}>
            {RUBRICS.map((r) => (
              <option key={r} value={r}>
                {RUBRIC_LABELS[r]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm text-gray-300">
          Дата выпуска
          <input type="date" className={inline} value={plannedDate} onChange={(e) => setPlannedDate(e.target.value)} />
        </label>
      </div>
      {!item && (
        <fieldset className="flex flex-col gap-2 text-sm text-gray-300">
          <legend className="mb-1">Где выходит</legend>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {CHANNELS.map((channel) => (
              <label key={channel} className="flex items-center gap-2">
                <input type="checkbox" checked={channels.includes(channel)} onChange={() => toggle(channel)} />
                {CHANNEL_LABELS[channel]}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <label className="flex flex-col gap-1 text-sm text-gray-300">
        Заметки
        <textarea className={`${field} min-h-20`} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Папка в posts/, идея, ссылки" />
      </label>
      {item && (
        <div className="flex flex-col gap-2">
          <label className="flex items-center gap-2 text-sm text-gray-300">
            <input type="checkbox" checked={cancelled} onChange={(e) => setCancelled(e.target.checked)} />
            Отменён
          </label>
          {cancelled && <input className={field} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Почему (необязательно)" maxLength={500} />}
        </div>
      )}
      <ErrorBox text={error} />
      <div className="flex items-center gap-2">
        <button className={primary} disabled={busy || !title.trim()} onClick={save}>
          {item ? 'Сохранить' : 'Добавить'}
        </button>
        <button className={button} onClick={onClose}>
          Отмена
        </button>
        {item && (
          <button className="ml-auto text-sm text-gray-400 hover:text-red-300" disabled={busy} onClick={remove}>
            Удалить
          </button>
        )}
      </div>
    </Dialog>
  );
}

const numberInput = (value: string) => (value.trim() === '' ? null : Math.max(0, Math.round(Number(value))));

function CellDialog({ item, cell, onClose, onSaved }: { item: PlanItem; cell: PlanCell; onClose: () => void; onSaved: () => void }) {
  const fromPanel = cell.source === 'panel' || !!cell.pending;
  const [planned, setPlanned] = useState(cell.state !== 'none');
  const [ownDate, setOwnDate] = useState(cell.ownDate ?? '');
  const [published, setPublished] = useState(cell.source === 'manual');
  const [publishedDate, setPublishedDate] = useState(cell.source === 'manual' && cell.publishedAt != null ? dayOf(cell.publishedAt) : today());
  const [url, setUrl] = useState(cell.source === 'manual' ? (cell.url ?? '') : '');
  const [views, setViews] = useState(cell.numbers?.views?.toString() ?? '');
  const [likes, setLikes] = useState(cell.numbers?.likes?.toString() ?? '');
  const [comments, setComments] = useState(cell.numbers?.comments?.toString() ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const typedNumbers = MANUAL_NUMBERS.includes(cell.channel) || !AUTO.includes(cell.channel);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const keep = planned || published;
      await api(`/api/admin/plan/${item.id}/cells/${cell.channel}`, {
        method: 'PUT',
        body: keep
          ? {
              planned: true,
              plannedDate: ownDate || null,
              publishedDate: published && !fromPanel ? publishedDate : null,
              url: published && !fromPanel ? url : '',
              views: typedNumbers ? numberInput(views) : null,
              likes: typedNumbers ? numberInput(likes) : null,
              comments: typedNumbers ? numberInput(comments) : null,
            }
          : { planned: false },
      });
      onSaved();
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  };

  return (
    <Dialog title={`${item.title} · ${CHANNEL_LABELS[cell.channel]}`} onClose={onClose}>
      {fromPanel ? (
        <p className="text-sm text-gray-300">
          {cell.source === 'panel' ? 'Выпущен из вкладки «Соцсети»' : `Публикация из вкладки «Соцсети»: ${PENDING_LABELS[cell.pending!.status] ?? cell.pending!.status}`}
          {cell.publishedAt != null && ` ${formatDay(dayOf(cell.publishedAt))}`}
          {cell.url && (
            <>
              {' · '}
              <a className="text-sky-400 underline" href={cell.url} target="_blank" rel="noreferrer">
                открыть
              </a>
            </>
          )}
          {cell.pending?.error && <span className="block text-amber-300 mt-1">{cell.pending.error}</span>}
        </p>
      ) : (
        <label className="flex items-center gap-2 text-sm text-gray-300">
          <input type="checkbox" checked={planned || published} onChange={(e) => {
              setPlanned(e.target.checked);
              if (!e.target.checked) setPublished(false);
            }}
          />
          Выходит здесь
        </label>
      )}
      {(planned || published || fromPanel) && (
        <>
          <label className="flex flex-col gap-1 text-sm text-gray-300">
            <span>
              Своя дата <span className="text-xs text-gray-500">иначе дата поста: {formatDay(item.plannedDate)}</span>
            </span>
            <input type="date" className={inline} value={ownDate} onChange={(e) => setOwnDate(e.target.value)} />
          </label>
          {!fromPanel && (
            <div className="flex flex-col gap-2">
              <label className="flex items-center gap-2 text-sm text-gray-300">
                <input type="checkbox" checked={published} onChange={(e) => {
                    setPublished(e.target.checked);
                    if (e.target.checked) setPlanned(true);
                  }}
                />
                Выпущен
              </label>
              {published && (
                <div className="flex flex-wrap gap-3">
                  <input type="date" className={inline} value={publishedDate} onChange={(e) => setPublishedDate(e.target.value)} aria-label="Дата выпуска" />
                  <input className={`${field} flex-1 min-w-48`} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Ссылка на пост" />
                </div>
              )}
            </div>
          )}
          {typedNumbers && (published || cell.source === 'panel') && (
            <div className="grid grid-cols-3 gap-3 text-sm text-gray-300">
              {(
                [
                  ['Просмотры', views, setViews],
                  ['Лайки', likes, setLikes],
                  ['Комментарии', comments, setComments],
                ] as const
              ).map(([label, value, set]) => (
                <label key={label} className="flex flex-col gap-1">
                  {label}
                  <input type="number" min={0} className={field} value={value} onChange={(e) => set(e.target.value)} />
                </label>
              ))}
            </div>
          )}
        </>
      )}
      {NO_STATS[cell.channel] && <p className="text-xs text-amber-200/80">{NO_STATS[cell.channel]}</p>}
      <ErrorBox text={error} />
      <div className="flex gap-2">
        <button className={primary} disabled={busy || (published && !publishedDate)} onClick={save}>
          Сохранить
        </button>
        <button className={button} onClick={onClose}>
          Отмена
        </button>
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------------------------

type Editing = { kind: 'new' } | { kind: 'item'; id: number } | { kind: 'cell'; id: number; channel: Channel } | null;

export function PlanPage() {
  const [items, setItems] = useState<PlanItem[] | null>(null);
  const [stats, setStats] = useState<PlanStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rubric, setRubric] = useState<Rubric | 'all'>('all');
  const [showCancelled, setShowCancelled] = useState(false);
  const [editing, setEditing] = useState<Editing>(null);
  const [loadingStats, setLoadingStats] = useState(false);

  const load = useCallback(() => {
    api<PlanItem[]>('/api/admin/plan')
      .then(setItems)
      .catch((err) => setError(message(err)));
  }, []);
  const loadStats = useCallback((refresh = false) => {
    setLoadingStats(true);
    api<PlanStats>(`/api/admin/plan/stats?refresh=${refresh ? 1 : 0}`)
      .then(setStats)
      .catch((err) => setError(message(err)))
      .finally(() => setLoadingStats(false));
  }, []);
  useEffect(() => {
    load();
    loadStats();
  }, [load, loadStats]);

  const shown = useMemo(
    () => (items ?? []).filter((item) => (rubric === 'all' || item.rubric === rubric) && (showCancelled || !item.cancelled)),
    [items, rubric, showCancelled]
  );
  const overdue = (items ?? []).filter((item) => CHANNELS.some((c) => item.cells[c].state === 'overdue')).length;

  const close = useCallback(() => setEditing(null), []);
  const saved = useCallback(() => {
    setEditing(null);
    load();
  }, [load]);
  const current = editing && editing.kind !== 'new' ? items?.find((i) => i.id === editing.id) : undefined;

  if (error && !items) return <ErrorBox text={error} />;
  if (!items) return <p className="text-gray-400">Загрузка…</p>;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <button className={primary} onClick={() => setEditing({ kind: 'new' })}>
          Новый пост
        </button>
        <select className={`${inline} py-1.5 text-sm`} value={rubric} onChange={(e) => setRubric(e.target.value as Rubric | 'all')} aria-label="Рубрика">
          <option value="all">Все рубрики</option>
          {RUBRICS.map((r) => (
            <option key={r} value={r}>
              {RUBRIC_LABELS[r]}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm text-gray-300">
          <input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} />
          Отменённые
        </label>
        {overdue > 0 && <span className="text-sm text-red-300">Просрочено: {overdue}</span>}
        <button className={`${button} ml-auto`} disabled={loadingStats} onClick={() => loadStats(true)}>
          {loadingStats ? 'Загрузка…' : 'Обновить статистику'}
        </button>
      </div>
      <ErrorBox text={error} />
      {stats?.errors.length ? <p className="text-xs text-amber-300">Статистика: {stats.errors.join('; ')}</p> : null}

      <div className="flex flex-wrap gap-3 text-xs text-gray-400">
        {(['planned', 'overdue', 'published', 'none', 'cancelled'] as const).map((state) => (
          <span key={state} className="flex items-center gap-1.5">
            <span className={`inline-block w-3.5 h-3.5 rounded border ${STATE_STYLES[state].cell} ${state === 'none' ? '!border-gray-600' : ''}`} />
            {STATE_STYLES[state].label}
          </span>
        ))}
        <span>⏳ в очереди «Соцсетей» · ⚠ ошибка публикации · ↗ есть ссылка</span>
      </div>

      {shown.length === 0 ? (
        <p className="text-sm text-gray-500">{items.length ? 'Ничего не подходит под фильтр' : 'План пуст: добавьте первый пост'}</p>
      ) : (
        <div className="overflow-x-auto bg-gray-800 rounded-lg">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="text-xs text-gray-400 text-left">
                <th className="p-2 font-medium sticky left-0 bg-gray-800 min-w-48">Пост</th>
                <th className="p-2 font-medium whitespace-nowrap">План</th>
                <th className="p-2 font-medium whitespace-nowrap">Факт</th>
                {CHANNELS.map((c) => (
                  <th key={c} className="p-2 font-medium min-w-24">
                    {CHANNEL_LABELS[c]}
                    {!AUTO.includes(c) && <span className="text-gray-600" title="Отмечается вручную"> ✎</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((item) => (
                <tr key={item.id} className="border-t border-gray-700">
                  <td className="p-2 sticky left-0 bg-gray-800">
                    <button className="text-left hover:text-sky-300" onClick={() => setEditing({ kind: 'item', id: item.id })} title={item.cancelled && item.cancelReason ? `Отменён: ${item.cancelReason}` : item.notes || undefined}>
                      <span className={`block font-medium ${item.cancelled ? 'line-through text-gray-500' : 'text-white'}`}>{item.title}</span>
                      <span className="block text-xs text-gray-400">
                        {RUBRIC_LABELS[item.rubric]}
                        {item.cancelled && ' · отменён'}
                      </span>
                    </button>
                  </td>
                  <td className="p-2 whitespace-nowrap text-gray-300">{formatDay(item.plannedDate)}</td>
                  <td className="p-2 whitespace-nowrap text-gray-300">{formatDay(item.publishedDate)}</td>
                  {CHANNELS.map((channel) => {
                    const cell = item.cells[channel];
                    const numbers = stats?.cells[`${item.id}:${channel}`] ?? (cell.state === 'published' ? cell.numbers : null);
                    return <Cell key={channel} item={item} cell={cell} numbers={numbers} onOpen={() => setEditing({ kind: 'cell', id: item.id, channel })} />;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing?.kind === 'new' && <ItemDialog item={null} onClose={close} onSaved={saved} />}
      {editing?.kind === 'item' && current && <ItemDialog item={current} onClose={close} onSaved={saved} />}
      {editing?.kind === 'cell' && current && <CellDialog item={current} cell={current.cells[editing.channel]} onClose={close} onSaved={saved} />}
    </div>
  );
}
