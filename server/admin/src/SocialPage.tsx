import { ReactNode, useCallback, useEffect, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Network } from '../../src/social/common';
import type { MediaRecord } from '../../src/social/media';
import type { Post, Target } from '../../src/social/posts';
import type { SocialStatus } from '../../src/social/routes';
import type { TelegramStats } from '../../src/social/stats';
import type { TelegramProfile } from '../../src/social/telegram';
import type { VkProfile, VkStats } from '../../src/social/vk';
import { api, uploadFile } from './api';

/**
 * Social networks: Telegram and VK through their APIs (profile, posts with a queue, statistics);
 * YouTube, TikTok and Instagram in Postiz, linked from here (POSTIZ_URL).
 */

const NETWORK_LABELS: Record<Network, string> = { telegram: 'Telegram', vk: 'ВКонтакте' };
/** Text limits as the server checks them (src/social/common.ts LIMITS) */
const LIMITS: Record<Network, { text: number; caption: number }> = { telegram: { text: 4096, caption: 1024 }, vk: { text: 16384, caption: 16384 } };

/** Texts from the brand book (brand/book/02-social.md) */
const BRAND = {
  telegram: {
    title: 'Checkblade — разбор шахматных партий',
    description:
      'Разбираем партии ход за ходом: блестящие ходы, единственные ходы и зевки — с анимацией, как на сайте. Свою партию можно разобрать бесплатно на checkblade.ru',
  },
  vk: {
    title: 'Checkblade · разбор шахматных партий',
    description:
      'Checkblade — анимированный разбор шахматных партий. Загрузите игру с Chess.com, Lichess или из PGN: Stockfish прямо в браузере оценит каждый ход. Блестящий ход встряхивает доску, единственный рассекает её ударом клинка, зевок поднимает красный барьер. Бесплатно и без регистрации.',
    website: 'https://checkblade.ru',
  },
};

const field = 'w-full px-3 py-2 bg-gray-900 border border-gray-700 rounded-md text-white outline-none focus:border-gray-500';
const button = 'px-3 py-1.5 rounded-md bg-gray-700 hover:bg-gray-600 disabled:opacity-40 text-sm';
const primary = 'px-4 py-2 rounded-md bg-sky-700 hover:bg-sky-600 disabled:opacity-40 text-sm font-medium text-white';
const GRID = '#374151';
const AXIS_TICK = { fill: '#9ca3af', fontSize: 12 };

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const formatNumber = (n: number) => n.toLocaleString('ru-RU');
const formatDay = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
const formatTime = (ms: number) => new Date(ms).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function Card({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="bg-gray-800 rounded-lg p-4 flex flex-col gap-3 min-w-0">
      <div className="flex items-center gap-3">
        <h2 className="text-base font-semibold text-white">{title}</h2>
        <div className="ml-auto flex items-center gap-2">{actions}</div>
      </div>
      {children}
    </section>
  );
}

function ErrorBox({ text }: { text: string | null }) {
  if (!text) return null;
  return <div className="bg-red-900/30 border border-red-800 rounded-md p-3 text-sm text-red-200">{text}</div>;
}

/** Picks a file and uploads it; shows its name */
function FilePicker({ label, accept, media, onUploaded, onClear }: { label: string; accept: string; media: MediaRecord | null; onUploaded: (m: MediaRecord) => void; onClear: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      onUploaded(await uploadFile<MediaRecord>('/api/admin/social/media', file));
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2 text-sm">
        <label className={`${button} cursor-pointer`}>
          {busy ? 'Загрузка…' : label}
          <input type="file" accept={accept} className="hidden" disabled={busy} onChange={(e) => pick(e.target.files?.[0])} />
        </label>
        {media && (
          <>
            <span className="truncate text-gray-300">
              {media.name} · {(media.size / 1024 / 1024).toFixed(1)} МБ
            </span>
            <button className="text-gray-400 hover:text-white" onClick={onClear}>
              Убрать
            </button>
          </>
        )}
      </div>
      {error && <span className="text-xs text-red-400">{error}</span>}
    </div>
  );
}

function MediaPreview({ media }: { media: MediaRecord }) {
  const src = `/api/admin/social/media/${media.id}`;
  return media.type.startsWith('video/') ? (
    <video src={src} controls className="max-h-64 rounded-md bg-black" />
  ) : (
    <img src={src} alt="" className="max-h-64 rounded-md object-contain bg-gray-900" />
  );
}

// ---------------------------------------------------------------------------------------------
// Connections

const POSTIZ_NETWORKS = ['YouTube', 'TikTok', 'Instagram'];

function Connections({ status }: { status: SocialStatus }) {
  return (
    <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
      {(['telegram', 'vk'] as const).map((network) => {
        const { configured, account } = status.networks[network];
        return (
          <div key={network} className="bg-gray-800 rounded-lg p-3 flex flex-col gap-1">
            <span className="font-semibold text-white">{NETWORK_LABELS[network]}</span>
            {configured ? (
              <span className="text-sm text-emerald-400">Подключён · {network === 'vk' ? `id ${account}` : account}</span>
            ) : (
              <span className="text-sm text-gray-400">
                Не подключён: {network === 'telegram' ? 'TELEGRAM_BOT_TOKEN, TELEGRAM_CHANNEL' : 'VK_TOKEN, VK_GROUP_ID'} в .env сервера
              </span>
            )}
          </div>
        );
      })}
      {POSTIZ_NETWORKS.map((name) => (
        <div key={name} className="bg-gray-800 rounded-lg p-3 flex flex-col gap-1">
          <span className="font-semibold text-white">{name}</span>
          {status.postizUrl ? (
            <a href={status.postizUrl} target="_blank" rel="noreferrer" className="text-sm text-sky-400 hover:underline">
              Публикация и статистика в Postiz
            </a>
          ) : (
            <span className="text-sm text-gray-400">Через Postiz: POSTIZ_URL в .env сервера (deploy/postiz/README.md)</span>
          )}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// New post

/** Value of a datetime-local input, an hour from now */
const inAnHour = () => {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  d.setSeconds(0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

function Composer({ status, onCreated }: { status: SocialStatus; onCreated: () => void }) {
  const connected = (['telegram', 'vk'] as const).filter((n) => status.networks[n].configured);
  const [text, setText] = useState('');
  const [media, setMedia] = useState<MediaRecord | null>(null);
  const [networks, setNetworks] = useState<Network[]>(connected);
  const [when, setWhen] = useState<'now' | 'later'>('now');
  const [at, setAt] = useState(inAnHour);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const toggle = (network: Network) => setNetworks((list) => (list.includes(network) ? list.filter((n) => n !== network) : [...list, network]));
  const length = text.trim().length;

  const submit = async () => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const publishAt = when === 'later' ? new Date(at).getTime() : null;
      await api<Post>('/api/admin/social/posts', { method: 'POST', body: { text, mediaId: media?.id ?? null, networks, publishAt } });
      setText('');
      setMedia(null);
      setDone(when === 'later' ? `Запланирован на ${formatTime(publishAt!)}` : 'Публикуется…');
      onCreated();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };

  if (!connected.length) {
    return (
      <Card title="Новый пост">
        <p className="text-sm text-gray-400">Подключите Telegram или ВКонтакте, чтобы публиковать отсюда.</p>
      </Card>
    );
  }

  return (
    <Card title="Новый пост">
      <textarea className={`${field} min-h-36`} value={text} onChange={(e) => setText(e.target.value)} placeholder="Текст поста" />
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-400">
        {networks.map((network) => {
          const limit = media ? LIMITS[network].caption : LIMITS[network].text;
          return (
            <span key={network} className={length > limit ? 'text-red-400' : ''}>
              {NETWORK_LABELS[network]}: {length} / {limit}
              {media && network === 'telegram' ? ' (подпись к файлу)' : ''}
            </span>
          );
        })}
      </div>
      <FilePicker label="Фото или видео" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" media={media} onUploaded={setMedia} onClear={() => setMedia(null)} />
      {media && <MediaPreview media={media} />}
      <div className="flex flex-wrap items-center gap-4 text-sm">
        {connected.map((network) => (
          <label key={network} className="flex items-center gap-2">
            <input type="checkbox" checked={networks.includes(network)} onChange={() => toggle(network)} />
            {NETWORK_LABELS[network]}
          </label>
        ))}
        <span className="text-gray-600">|</span>
        <label className="flex items-center gap-2">
          <input type="radio" checked={when === 'now'} onChange={() => setWhen('now')} />
          Сейчас
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" checked={when === 'later'} onChange={() => setWhen('later')} />
          Запланировать
        </label>
        {when === 'later' && <input type="datetime-local" className={`${field} w-auto`} value={at} onChange={(e) => setAt(e.target.value)} />}
        <button className={`${primary} ml-auto`} disabled={busy || !networks.length || (!length && !media)} onClick={submit}>
          {busy ? 'Отправка…' : when === 'later' ? 'Запланировать' : 'Опубликовать'}
        </button>
      </div>
      <ErrorBox text={error} />
      {done && <p className="text-sm text-emerald-400">{done}</p>}
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// Queue and history

const TARGET_LABELS: Record<Target['status'], { text: string; color: string }> = {
  scheduled: { text: 'Запланирован', color: 'text-sky-300' },
  publishing: { text: 'Публикуется…', color: 'text-amber-300' },
  published: { text: 'Опубликован', color: 'text-emerald-400' },
  failed: { text: 'Ошибка', color: 'text-red-400' },
};

function Posts({ posts, reload }: { posts: Post[]; reload: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const act = async (path: string, method: 'POST' | 'DELETE') => {
    setError(null);
    try {
      await api(path, { method });
      reload();
    } catch (err) {
      setError(message(err));
    }
  };
  return (
    <Card title="Очередь и история" actions={<button className={button} onClick={reload}>Обновить</button>}>
      <ErrorBox text={error} />
      {posts.length === 0 && <p className="text-sm text-gray-500">Постов пока нет</p>}
      <div className="flex flex-col divide-y divide-gray-700">
        {posts.map((post) => {
          const targets = Object.entries(post.targets) as [Network, Target][];
          const anyFailed = targets.some(([, t]) => t.status === 'failed');
          const deletable = targets.every(([, t]) => t.status === 'scheduled' || t.status === 'failed');
          return (
            <div key={post.id} className="py-3 flex flex-col gap-1.5">
              <div className="flex items-center gap-3 text-xs text-gray-400">
                <span>{formatTime(post.publishAt)}</span>
                {post.media && <span>{post.media.type.startsWith('video/') ? 'Видео' : 'Фото'}: {post.media.name}</span>}
                <span className="ml-auto flex gap-3">
                  {anyFailed && (
                    <button className="text-sky-400 hover:underline" onClick={() => act(`/api/admin/social/posts/${post.id}/retry`, 'POST')}>
                      Повторить
                    </button>
                  )}
                  {deletable && (
                    <button className="text-gray-400 hover:text-red-300" onClick={() => act(`/api/admin/social/posts/${post.id}`, 'DELETE')}>
                      Удалить
                    </button>
                  )}
                </span>
              </div>
              <p className="text-sm text-gray-200 whitespace-pre-wrap line-clamp-3">{post.text || '—'}</p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                {targets.map(([network, target]) => (
                  <span key={network} className={TARGET_LABELS[target.status].color}>
                    {NETWORK_LABELS[network]}: {TARGET_LABELS[target.status].text}
                    {target.url && (
                      <>
                        {' · '}
                        <a href={target.url} target="_blank" rel="noreferrer" className="underline">
                          открыть
                        </a>
                      </>
                    )}
                    {target.error && <span className="text-red-300"> — {target.error}</span>}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// Profiles

function TelegramProfileCard() {
  const [profile, setProfile] = useState<TelegramProfile | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [photo, setPhoto] = useState<MediaRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const show = (p: TelegramProfile) => {
    setProfile(p);
    setTitle(p.title);
    setDescription(p.description);
  };
  useEffect(() => {
    api<TelegramProfile>('/api/admin/social/profile/telegram').then(show).catch((err) => setError(message(err)));
  }, []);
  const save = async () => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      show(await api<TelegramProfile>('/api/admin/social/profile/telegram', { method: 'PUT', body: { title, description, photoId: photo?.id } }));
      setPhoto(null);
      setSaved(true);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card
      title="Профиль Telegram"
      actions={
        <button className={button} onClick={() => (setTitle(BRAND.telegram.title), setDescription(BRAND.telegram.description))}>
          Подставить из брендбука
        </button>
      }
    >
      <ErrorBox text={error} />
      {profile && (
        <>
          <p className="text-sm text-gray-400">
            {profile.username ? `@${profile.username}` : 'Закрытый канал'} · {formatNumber(profile.members)} подписчиков
          </p>
          <label className="flex flex-col gap-1 text-sm text-gray-300">
            Название <span className="text-xs text-gray-500">{title.length} / 128</span>
            <input className={field} value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-sm text-gray-300">
            Описание <span className="text-xs text-gray-500">{description.length} / 255</span>
            <textarea className={`${field} min-h-24`} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <FilePicker label="Новый аватар" accept="image/jpeg,image/png,image/webp" media={photo} onUploaded={setPhoto} onClear={() => setPhoto(null)} />
          <div className="flex items-center gap-3">
            <button className={primary} disabled={busy} onClick={save}>
              {busy ? 'Сохранение…' : 'Сохранить в Telegram'}
            </button>
            {saved && <span className="text-sm text-emerald-400">Сохранено</span>}
          </div>
        </>
      )}
    </Card>
  );
}

function VkProfileCard() {
  const [profile, setProfile] = useState<VkProfile | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [website, setWebsite] = useState('');
  const [photo, setPhoto] = useState<MediaRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const show = (p: VkProfile) => {
    setProfile(p);
    setTitle(p.title);
    setDescription(p.description);
    setWebsite(p.website);
  };
  useEffect(() => {
    api<VkProfile>('/api/admin/social/profile/vk').then(show).catch((err) => setError(message(err)));
  }, []);
  const save = async () => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      show(await api<VkProfile>('/api/admin/social/profile/vk', { method: 'PUT', body: { title, description, website, photoId: photo?.id } }));
      setPhoto(null);
      setSaved(true);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card
      title="Профиль ВКонтакте"
      actions={
        <button className={button} onClick={() => (setTitle(BRAND.vk.title), setDescription(BRAND.vk.description), setWebsite(BRAND.vk.website))}>
          Подставить из брендбука
        </button>
      }
    >
      <ErrorBox text={error} />
      {profile && (
        <>
          <p className="text-sm text-gray-400">
            <a href={`https://vk.com/${profile.screenName}`} target="_blank" rel="noreferrer" className="text-sky-400 hover:underline">
              vk.com/{profile.screenName}
            </a>{' '}
            · {formatNumber(profile.members)} участников
          </p>
          <label className="flex flex-col gap-1 text-sm text-gray-300">
            Название <span className="text-xs text-gray-500">{title.length} / 48</span>
            <input className={field} value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-sm text-gray-300">
            Описание
            <textarea className={`${field} min-h-24`} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-sm text-gray-300">
            Сайт
            <input className={field} value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://checkblade.ru" />
          </label>
          <FilePicker label="Новый аватар" accept="image/jpeg,image/png,image/webp" media={photo} onUploaded={setPhoto} onClear={() => setPhoto(null)} />
          <div className="flex items-center gap-3">
            <button className={primary} disabled={busy} onClick={save}>
              {busy ? 'Сохранение…' : 'Сохранить во ВКонтакте'}
            </button>
            {saved && <span className="text-sm text-emerald-400">Сохранено</span>}
          </div>
        </>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// Statistics

function Chart<T extends { date: string }>({ data, series }: { data: T[]; series: { key: keyof T & string; label: string; color: string }[] }) {
  if (data.length === 0) return <p className="text-sm text-gray-500">Пока нет данных</p>;
  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={GRID} strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="date" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: GRID }} tickFormatter={formatDay} minTickGap={24} />
        <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={44} allowDecimals={false} />
        <Tooltip
          contentStyle={{ background: '#111827', border: '1px solid #374151', borderRadius: 6 }}
          labelStyle={{ color: '#9ca3af' }}
          labelFormatter={(date) => formatDay(String(date))}
          formatter={(value, name) => [formatNumber(Number(value)), series.find((s) => s.key === name)?.label ?? name]}
        />
        {series.length > 1 && <Legend formatter={(key) => <span className="text-gray-300">{series.find((s) => s.key === key)?.label ?? key}</span>} />}
        {series.map((s) => (
          <Line key={s.key} type="monotone" dataKey={s.key} stroke={s.color} strokeWidth={2} dot={false} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

function TelegramStatsCard() {
  const [stats, setStats] = useState<TelegramStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<TelegramStats>('/api/admin/social/stats/telegram?days=90').then(setStats).catch((err) => setError(message(err)));
  }, []);
  return (
    <Card title="Telegram: подписчики">
      <ErrorBox text={error} />
      {stats && (
        <>
          <div className="text-3xl font-bold text-white tabular-nums">{formatNumber(stats.members)}</div>
          <Chart data={stats.byDay} series={[{ key: 'members', label: 'Подписчики', color: '#60a5fa' }]} />
          <p className="text-xs text-gray-500">
            Число подписчиков записывается раз в сутки. Просмотры постов Bot API не отдаёт: они в статистике канала в самом Telegram.
          </p>
        </>
      )}
    </Card>
  );
}

function VkStatsCard() {
  const [stats, setStats] = useState<(VkStats & { fetchedAt: number }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback((refresh = false) => {
    setError(null);
    api<VkStats & { fetchedAt: number }>(`/api/admin/social/stats/vk?days=30${refresh ? '&refresh=1' : ''}`)
      .then(setStats)
      .catch((err) => setError(message(err)));
  }, []);
  useEffect(() => load(), [load]);
  const sum = (key: 'subscribed' | 'unsubscribed') => stats?.byDay.reduce((total, day) => total + day[key], 0) ?? 0;
  return (
    <Card title="ВКонтакте: 30 дней" actions={<button className={button} onClick={() => load(true)}>Обновить</button>}>
      <ErrorBox text={error} />
      {stats && (
        <>
          <div className="grid grid-cols-3 gap-3">
            {[
              ['Участники', stats.members],
              ['Вступили', sum('subscribed')],
              ['Вышли', sum('unsubscribed')],
            ].map(([label, value]) => (
              <div key={label}>
                <div className="text-xs text-gray-400">{label}</div>
                <div className="text-2xl font-bold text-white tabular-nums">{formatNumber(value as number)}</div>
              </div>
            ))}
          </div>
          <Chart
            data={stats.byDay}
            series={[
              { key: 'reach', label: 'Охват', color: '#60a5fa' },
              { key: 'visitors', label: 'Посетители', color: '#f59e0b' },
            ]}
          />
          <table className="w-full text-sm">
            <thead className="text-xs text-gray-400 text-left">
              <tr>
                <th className="font-normal py-1">Пост</th>
                <th className="font-normal text-right">Просмотры</th>
                <th className="font-normal text-right">Лайки</th>
                <th className="font-normal text-right">Репосты</th>
                <th className="font-normal text-right">Комментарии</th>
              </tr>
            </thead>
            <tbody>
              {stats.posts.map((post) => (
                <tr key={post.url} className="border-t border-gray-700">
                  <td className="py-1.5 pr-3 max-w-0 w-full">
                    <a href={post.url} target="_blank" rel="noreferrer" className="block truncate text-gray-200 hover:text-sky-300">
                      {new Date(post.date * 1000).toLocaleDateString('ru-RU')} · {post.text || '—'}
                    </a>
                  </td>
                  {[post.views, post.likes, post.reposts, post.comments].map((n, i) => (
                    <td key={i} className="text-right tabular-nums text-gray-300 pl-3">
                      {formatNumber(n)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-gray-500">Данные на {new Date(stats.fetchedAt).toLocaleTimeString('ru-RU')} (кэш 10 минут)</p>
        </>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------

export function SocialPage() {
  const [status, setStatus] = useState<SocialStatus | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadPosts = useCallback(() => {
    api<Post[]>('/api/admin/social/posts').then(setPosts).catch((err) => setError(message(err)));
  }, []);
  useEffect(() => {
    api<SocialStatus>('/api/admin/social/status').then(setStatus).catch((err) => setError(message(err)));
    loadPosts();
  }, [loadPosts]);
  // While something is being published, the list follows it
  const pending = posts.some((p) => Object.values(p.targets).some((t) => t.status === 'publishing' || (t.status === 'scheduled' && p.publishAt <= Date.now())));
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(loadPosts, 3000);
    return () => clearInterval(timer);
  }, [pending, loadPosts]);

  if (error) return <ErrorBox text={error} />;
  if (!status) return <p className="text-gray-400">Загрузка…</p>;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <p className="text-sm text-gray-400">Telegram и ВКонтакте — отсюда; YouTube, TikTok и Instagram — в Postiz.</p>
        {status.postizUrl && (
          <a href={status.postizUrl} target="_blank" rel="noreferrer" className={`${button} ml-auto`}>
            Открыть Postiz
          </a>
        )}
      </div>
      <Connections status={status} />
      <Composer status={status} onCreated={loadPosts} />
      <Posts posts={posts} reload={loadPosts} />
      <div className="grid lg:grid-cols-2 gap-4">
        {status.networks.telegram.configured && <TelegramProfileCard />}
        {status.networks.vk.configured && <VkProfileCard />}
        {status.networks.telegram.configured && <TelegramStatsCard />}
        {status.networks.vk.configured && <VkStatsCard />}
      </div>
    </div>
  );
}
