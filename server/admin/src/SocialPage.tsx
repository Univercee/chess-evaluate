import { ReactNode, useCallback, useEffect, useState } from 'react';
import { Line, LineChart, ResponsiveContainer, Tooltip, YAxis } from 'recharts';
import type { AccountView } from '../../src/social/accounts';
import type { PostOptions } from '../../src/social/adapter';
import type { Kind, Network } from '../../src/social/common';
import type { PlanItem } from '../../src/plan';
import type { MediaRecord } from '../../src/social/media';
import type { Post, Target } from '../../src/social/posts';
import type { SocialStatus } from '../../src/social/routes';
import type { ProxyCheck, SettingsView } from '../../src/social/settings';
import type { NetworkHistory } from '../../src/social/stats';
import type { TelegramProfile } from '../../src/social/telegram';
import type { CreatorInfo } from '../../src/social/tiktok';
import type { VkProfile } from '../../src/social/vk';
import { api, uploadFile } from './api';

/**
 * Social networks: linking the accounts (YouTube, TikTok, Instagram through their login pages,
 * Telegram and VK with a token), each card with small charts of its followers, views and likes, the
 * apps' keys and the proxy, and the Telegram and VK profiles. Publications are prepared and sent
 * from the content plan (PlanPage.tsx), which reuses the pickers and checks exported here.
 */

const NETWORK_LABELS: Record<Network, string> = { youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram', telegram: 'Telegram', vk: 'ВКонтакте' };
const ORDER: Network[] = ['youtube', 'tiktok', 'instagram', 'telegram', 'vk'];
/** Text limits as the server checks them (src/social/common.ts LIMITS) */
export const LIMITS: Record<Network, { text: number; caption: number }> = {
  telegram: { text: 4096, caption: 1024 },
  vk: { text: 16384, caption: 16384 },
  youtube: { text: 5000, caption: 5000 },
  tiktok: { text: 2200, caption: 2200 },
  instagram: { text: 2200, caption: 2200 },
};
const TELEGRAM_MAX_BYTES = 50 * 1024 * 1024;
const MAX_VIDEO_BYTES = 1024 * 1024 * 1024;
const TIKTOK_PRIVACY: Record<string, string> = {
  PUBLIC_TO_EVERYONE: 'Все',
  MUTUAL_FOLLOW_FRIENDS: 'Друзья',
  FOLLOWER_OF_CREATOR: 'Подписчики',
  SELF_ONLY: 'Только я',
};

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
/** A field sized by its content (selects, the date) */
const inline = field.replace('w-full ', '');
const button = 'px-3 py-1.5 rounded-md bg-gray-700 hover:bg-gray-600 disabled:opacity-40 text-sm';
const primary = 'px-4 py-2 rounded-md bg-sky-700 hover:bg-sky-600 disabled:opacity-40 text-sm font-medium text-white';

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const formatNumber = (n: number) => n.toLocaleString('ru-RU');
const formatDay = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
const formatTime = (ms: number) => new Date(ms).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const formatSize = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
const isVideo = (type: string) => type.startsWith('video/');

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

// ---------------------------------------------------------------------------------------------
// Files

/** A photo that isn't JPEG becomes one (Instagram's feed takes only JPEG) */
async function toJpeg(file: File): Promise<File> {
  if (file.type === 'image/jpeg') return file;
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext('2d')!;
  // Transparent areas become the brand's ink, not black
  context.fillStyle = '#0b0f17';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
  if (!blob) throw new Error('Не удалось перевести фото в JPEG');
  return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
}

/** Size and length of a video, read by the browser before the upload */
function videoMeta(file: File): Promise<{ width: number; height: number; duration: number } | null> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    const done = (value: { width: number; height: number; duration: number } | null) => {
      URL.revokeObjectURL(url);
      resolve(value);
    };
    video.preload = 'metadata';
    video.onloadedmetadata = () => done({ width: video.videoWidth, height: video.videoHeight, duration: video.duration });
    video.onerror = () => done(null);
    video.src = url;
  });
}

async function uploadMedia(file: File, { jpeg = false } = {}): Promise<MediaRecord> {
  if (isVideo(file.type)) {
    if (file.size > MAX_VIDEO_BYTES) throw new Error('Видео больше 1 ГБ');
    const meta = await videoMeta(file);
    const headers: Record<string, string> = meta
      ? { 'X-Media-Width': String(meta.width), 'X-Media-Height': String(meta.height), 'X-Media-Duration': String(meta.duration) }
      : {};
    return uploadFile<MediaRecord>('/api/admin/social/media', file, headers);
  }
  return uploadFile<MediaRecord>('/api/admin/social/media', jpeg ? await toJpeg(file) : file);
}

/** Picks a file and uploads it; shows its name */
export function FilePicker({
  label,
  accept,
  media,
  jpeg,
  onUploaded,
  onClear,
}: {
  label: string;
  accept: string;
  media: MediaRecord | null;
  jpeg?: boolean;
  onUploaded: (m: MediaRecord) => void;
  onClear: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      onUploaded(await uploadMedia(file, { jpeg }));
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
          <input type="file" accept={accept} className="hidden" disabled={busy} onChange={(e) => (pick(e.target.files?.[0]), (e.target.value = ''))} />
        </label>
        {media && (
          <>
            <span className="truncate text-gray-300">
              {media.name} · {formatSize(media.size)}
              {media.width && media.height ? ` · ${media.width}×${media.height}` : ''}
              {media.duration ? ` · ${Math.round(media.duration)} с` : ''}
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

export function MediaPreview({ media }: { media: MediaRecord }) {
  const src = `/api/admin/social/media/${media.id}`;
  return isVideo(media.type) ? (
    <video src={src} controls className="max-h-72 rounded-md bg-black self-start" />
  ) : (
    <img src={src} alt="" className="max-h-72 rounded-md object-contain bg-gray-900 self-start" />
  );
}

// ---------------------------------------------------------------------------------------------
// Connections

function TokenForm({ network, onLinked }: { network: 'telegram' | 'vk'; onLinked: () => void }) {
  const [token, setToken] = useState('');
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/admin/social/accounts/${network}`, {
        method: 'POST',
        body: network === 'telegram' ? { token, channel: target } : { token, groupId: target },
      });
      onLinked();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-2 text-sm">
      <input className={field} type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder={network === 'telegram' ? 'Токен бота от @BotFather' : 'Токен администратора или ключ сообщества (право «стена»)'} />
      <input className={field} value={target} onChange={(e) => setTarget(e.target.value)} placeholder={network === 'telegram' ? '@канал или -100…' : 'id сообщества (цифры)'} />
      <button className={primary} disabled={busy || !token || !target} onClick={submit}>
        {busy ? 'Проверка…' : 'Подключить'}
      </button>
      {error && <span className="text-xs text-red-400">{error}</span>}
    </div>
  );
}

/** Where a network's views and likes come from (src/social/stats.ts accountNumbers) */
const SOURCES: Record<Network, { views: string | null; likes: string | null }> = {
  youtube: { views: 'всего на канале', likes: 'публикаций из админки' },
  tiktok: { views: 'публикаций из админки', likes: 'всего в аккаунте' },
  instagram: { views: null, likes: 'публикаций из админки' },
  vk: { views: 'публикаций из админки', likes: 'публикаций из админки' },
  telegram: { views: null, likes: null },
};

/** A small line of one number by day, with its latest value and the change over the period */
function Sparkline({ label, hint, points, color }: { label: string; hint: string; points: { date: string; value: number }[]; color: string }) {
  const last = points.at(-1)?.value ?? null;
  const change = points.length > 1 && last !== null ? last - points[0].value : null;
  return (
    <div className="flex flex-col gap-0.5" title={`${label}: ${hint}`}>
      <div className="flex items-baseline gap-1.5 text-xs">
        <span className="text-gray-400">{label}</span>
        <span className="ml-auto text-white font-semibold tabular-nums">{last === null ? '—' : formatNumber(last)}</span>
        {change !== null && change !== 0 && (
          <span className={`tabular-nums ${change > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
            {change > 0 ? '+' : ''}
            {formatNumber(change)}
          </span>
        )}
      </div>
      <div className="h-8">
        {points.length > 1 ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points} margin={{ top: 2, right: 2, bottom: 2, left: 2 }}>
              <YAxis hide domain={['dataMin', 'dataMax']} />
              <Tooltip
                contentStyle={{ background: '#111827', border: '1px solid #374151', borderRadius: 6, fontSize: 12, padding: '2px 6px' }}
                labelStyle={{ color: '#9ca3af' }}
                labelFormatter={(_, payload) => (payload?.[0] ? formatDay(String(payload[0].payload.date)) : '')}
                formatter={(value) => [formatNumber(Number(value)), label]}
              />
              <Line type="monotone" dataKey="value" stroke={color} strokeWidth={1.5} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-full border-b border-dashed border-gray-700 text-[10px] text-gray-500 flex items-end">{points.length ? 'история копится с сегодняшнего дня' : ''}</div>
        )}
      </div>
    </div>
  );
}

/** Followers, views and likes of a linked network over the last 30 days */
function CardCharts({ network, history }: { network: Network; history: NetworkHistory | undefined }) {
  if (!history) return <span className="text-xs text-gray-500">Загрузка статистики…</span>;
  const series = (key: 'followers' | 'views' | 'likes') =>
    history.byDay.filter((d) => d[key] !== null).map((d) => ({ date: d.date, value: d[key] as number }));
  const source = SOURCES[network];
  return (
    <div className="flex flex-col gap-1.5 border-t border-gray-700 pt-2">
      <Sparkline label="Подписчики" hint="за 30 дней" points={series('followers')} color="#38bdf8" />
      {source.views && <Sparkline label="Просмотры" hint={source.views} points={series('views')} color="#a78bfa" />}
      {source.likes && <Sparkline label="Лайки" hint={source.likes} points={series('likes')} color="#f472b6" />}
      {!source.views && !source.likes && <span className="text-[11px] text-gray-500">{network === 'telegram' ? 'Просмотры и лайки Telegram не отдаёт боту' : 'Просмотры не отдаются через API'}</span>}
      {history.error && <span className="text-[11px] text-amber-300">Сегодняшние цифры не получены: {history.error}</span>}
    </div>
  );
}

function ConnectionCard({ network, info, history, reload }: { network: Network; info: SocialStatus['networks'][Network]; history: NetworkHistory | undefined; reload: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState(false);
  const account: AccountView | null = info.account;

  const login = async () => {
    setError(null);
    try {
      const { url } = await api<{ url: string }>(`/api/admin/social/connect/${network}`);
      window.location.assign(url);
    } catch (err) {
      setError(message(err));
    }
  };
  const unlink = async () => {
    if (!window.confirm(`Отвязать ${NETWORK_LABELS[network]}? Запланированные туда публикации не уйдут.`)) return;
    await api(`/api/admin/social/accounts/${network}`, { method: 'DELETE' }).catch((err) => setError(message(err)));
    reload();
  };
  const expiresSoon = account?.expiresAt && account.expiresAt - Date.now() < 7 * 24 * 60 * 60 * 1000 && network !== 'youtube' && network !== 'tiktok';

  return (
    <div className="bg-gray-800 rounded-lg p-3 flex flex-col gap-2 min-w-0">
      <div className="flex items-center gap-2">
        {account?.avatar && <img src={account.avatar} alt="" className="w-7 h-7 rounded-full object-cover" referrerPolicy="no-referrer" />}
        <span className="font-semibold text-white">{NETWORK_LABELS[network]}</span>
      </div>
      {account ? (
        <>
          <span className="text-sm text-gray-300 truncate">
            {account.url ? (
              <a href={account.url} target="_blank" rel="noreferrer" className="text-sky-400 hover:underline">
                {account.name}
              </a>
            ) : (
              account.name
            )}
          </span>
          {account.needsReconnect ? (
            <span className="text-sm text-red-400">Нужно подключить заново</span>
          ) : expiresSoon ? (
            <span className="text-sm text-amber-300">Доступ скоро истечёт</span>
          ) : (
            <span className="text-sm text-emerald-400">Подключён</span>
          )}
          {network === 'vk' && account.extra.mode === 'group' && (
            <span className="text-xs text-gray-400">Ключ сообщества: посты только текстом, без видео и охвата</span>
          )}
          <div className="flex flex-wrap gap-2 mt-auto">
            {info.oauth ? (
              <button className={button} onClick={login}>
                Переподключить
              </button>
            ) : (
              <button className={button} onClick={() => setForm(!form)}>
                Сменить токен
              </button>
            )}
            <button className={button} onClick={unlink}>
              Отвязать
            </button>
          </div>
          {!account.needsReconnect && <CardCharts network={network} history={history} />}
        </>
      ) : info.missing ? (
        <span className="text-xs text-gray-400">Задайте {info.missing} (server/SOCIAL.md)</span>
      ) : info.oauth ? (
        <button className={`${primary} mt-auto`} onClick={login}>
          Подключить
        </button>
      ) : (
        !form && (
          <button className={`${primary} mt-auto`} onClick={() => setForm(true)}>
            Подключить
          </button>
        )
      )}
      {form && !info.oauth && (
        <TokenForm
          network={network as 'telegram' | 'vk'}
          onLinked={() => {
            setForm(false);
            reload();
          }}
        />
      )}
      {error && <span className="text-xs text-red-400">{error}</span>}
    </div>
  );
}


// ---------------------------------------------------------------------------------------------
// App keys and the proxy

const APPS: { network: 'youtube' | 'tiktok' | 'instagram'; title: string; idLabel: string; secretLabel: string; where: string }[] = [
  { network: 'youtube', title: 'YouTube', idLabel: 'Client ID', secretLabel: 'Client secret', where: 'Google Cloud → Credentials → OAuth client (Web application)' },
  { network: 'tiktok', title: 'TikTok', idLabel: 'Client key', secretLabel: 'Client secret', where: 'TikTok for Developers → приложение → Credentials' },
  {
    network: 'instagram',
    title: 'Instagram',
    idLabel: 'App ID (приложения Meta)',
    secretLabel: 'App secret (приложения Meta)',
    where: 'Meta for Developers → App settings → Basic; Configuration ID — в Facebook Login for Business → Configurations (Instagram API with Unified login)',
  },
];

/** One app's keys: the id is shown, the secret only as "set …abcd" */
function AppKeysForm({ app, view, onSaved }: { app: (typeof APPS)[number]; view: SettingsView; onSaved: (v: SettingsView) => void }) {
  const current = view.apps[app.network];
  const [id, setId] = useState(current.id);
  const [secret, setSecret] = useState('');
  // Instagram (Unified login): the Facebook Login for Business configuration
  const [config, setConfig] = useState(current.config ?? '');
  const hasConfig = app.network === 'instagram';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (body: { id?: string; secret?: string; config?: string }) => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await api<SettingsView>('/api/admin/social/settings', { method: 'PUT', body: { apps: { [app.network]: body } } }));
      setSecret('');
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };
  const changed = id.trim() !== current.id || secret.trim() !== '' || (hasConfig && config.trim() !== (current.config ?? ''));
  return (
    <div className="bg-gray-900/50 rounded-md p-3 flex flex-col gap-2 text-sm min-w-0">
      <span className="font-semibold text-white">{app.title}</span>
      <span className="text-xs text-gray-500">{app.where}</span>
      <label className="flex flex-col gap-1 text-gray-300">
        {app.idLabel}
        <input className={field} value={id} onChange={(e) => setId(e.target.value)} autoComplete="off" />
      </label>
      <label className="flex flex-col gap-1 text-gray-300">
        <span>
          {app.secretLabel} <span className="text-xs text-gray-500">{current.secret ? `задан ${current.secret}` : 'не задан'}</span>
        </span>
        <input className={field} type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={current.secret ? 'новый, чтобы заменить' : ''} autoComplete="new-password" />
      </label>
      {hasConfig && (
        <label className="flex flex-col gap-1 text-gray-300">
          Configuration ID
          <input className={field} value={config} onChange={(e) => setConfig(e.target.value)} inputMode="numeric" autoComplete="off" />
        </label>
      )}
      <span className="text-xs text-gray-400 break-all">
        Redirect URI: <code className="text-gray-200">{view.redirectUris[app.network]}</code>
      </span>
      <div className="flex flex-wrap gap-2">
        <button className={primary} disabled={busy || !changed || !view.canStore} onClick={() => save({ id: id.trim(), ...(secret.trim() ? { secret: secret.trim() } : {}), ...(hasConfig ? { config: config.trim() } : {}) })}>
          Сохранить
        </button>
        {current.secret && (
          <button className={button} disabled={busy} onClick={() => window.confirm(`Удалить секрет ${app.title}?`) && save({ secret: '' })}>
            Удалить секрет
          </button>
        )}
      </div>
      {error && <span className="text-xs text-red-400">{error}</span>}
    </div>
  );
}

function ProxyForm({ view, onSaved }: { view: SettingsView; onSaved: (v: SettingsView) => void }) {
  const [url, setUrl] = useState('');
  const [networks, setNetworks] = useState<Network[]>(view.proxy.networks);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checks, setChecks] = useState<ProxyCheck[] | null>(null);
  const [checking, setChecking] = useState(false);
  const save = async (proxy: { url?: string; networks?: Network[] }) => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await api<SettingsView>('/api/admin/social/settings', { method: 'PUT', body: { proxy } }));
      setUrl('');
      setChecks(null);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };
  const check = async () => {
    setChecking(true);
    setError(null);
    try {
      setChecks(await api<ProxyCheck[]>('/api/admin/social/settings/check', { method: 'POST' }));
    } catch (err) {
      setError(message(err));
    } finally {
      setChecking(false);
    }
  };
  const toggle = (n: Network) => setNetworks((list) => (list.includes(n) ? list.filter((x) => x !== n) : [...list, n]));
  const networksChanged = networks.slice().sort().join() !== view.proxy.networks.slice().sort().join();
  const cell = (text: string | null) => (text === null ? <span className="text-gray-600">—</span> : <span className={text.startsWith('ok') ? 'text-emerald-400' : 'text-red-300'}>{text}</span>);
  return (
    <div className="bg-gray-900/50 rounded-md p-3 flex flex-col gap-2 text-sm">
      <span className="font-semibold text-white">Прокси</span>
      <span className="text-xs text-gray-500">
        telegram-api-proxy за рубежом (тот же, что у EasyMusic). В его PROXY_HOSTS: <code className="text-gray-300">{view.proxyHosts.join(' ')}</code>
      </span>
      <span className="text-gray-300">{view.proxy.set ? `Включён: ${view.proxy.name}` : 'Не задан: все запросы идут напрямую'}</span>
      <div className="flex flex-wrap gap-2">
        <input
          className={`${field} flex-1 min-w-64`}
          type="password"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="http://user:password@host:port или http://social-tunnel:8888"
          autoComplete="new-password"
        />
        <button className={primary} disabled={busy || !url.trim() || !view.canStore} onClick={() => save({ url: url.trim() })}>
          {view.proxy.set ? 'Заменить' : 'Сохранить'}
        </button>
        {view.proxy.set && (
          <button className={button} disabled={busy} onClick={() => window.confirm('Отключить прокси?') && save({ url: '' })}>
            Отключить
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <span className="text-gray-400">Через прокси:</span>
        {ORDER.map((n) => (
          <label key={n} className="flex items-center gap-2">
            <input type="checkbox" checked={networks.includes(n)} onChange={() => toggle(n)} />
            {NETWORK_LABELS[n]}
          </label>
        ))}
        {networksChanged && (
          <button className={button} disabled={busy} onClick={() => save({ networks })}>
            Сохранить выбор
          </button>
        )}
      </div>
      <div>
        <button className={button} disabled={checking} onClick={check}>
          {checking ? 'Проверка… (до 10 с)' : 'Проверить доступ к сетям'}
        </button>
      </div>
      {checks && (
        <table className="w-full text-xs">
          <thead className="text-gray-400 text-left">
            <tr>
              <th className="font-normal py-1">Хост</th>
              <th className="font-normal">Напрямую</th>
              <th className="font-normal">Через прокси</th>
            </tr>
          </thead>
          <tbody>
            {checks.map((c) => (
              <tr key={c.host} className="border-t border-gray-700">
                <td className="py-1 pr-3 text-gray-200">{c.host}</td>
                <td className="pr-3">{cell(c.direct)}</td>
                <td>{cell(c.proxy)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {error && <span className="text-xs text-red-400">{error}</span>}
    </div>
  );
}

/** App keys and the proxy, stored encrypted on the server; collapsed once everything is set */
function KeysCard({ onChanged }: { onChanged: () => void }) {
  const [view, setView] = useState<SettingsView | null>(null);
  const [open, setOpen] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<SettingsView>('/api/admin/social/settings')
      .then((v) => {
        setView(v);
        // Open while an app has no keys yet
        setOpen((o) => o ?? Object.values(v.apps).some((a) => !a.id || !a.secret));
      })
      .catch((err) => setError(message(err)));
  }, []);
  const saved = (v: SettingsView) => {
    setView(v);
    onChanged();
  };
  return (
    <Card
      title="Ключи и прокси"
      actions={
        <button className={button} onClick={() => setOpen(!open)}>
          {open ? 'Свернуть' : 'Показать'}
        </button>
      }
    >
      <ErrorBox text={error} />
      {view && !view.canStore && <ErrorBox text="Задайте SOCIAL_SECRET в .env сервера (openssl rand -hex 32): без него ключи и токены негде хранить." />}
      {view && open && (
        <>
          <p className="text-xs text-gray-400">
            Ключи хранятся на сервере в зашифрованном виде и обратно не показываются. Адрес админки для приложений сетей: <code className="text-gray-200">{view.publicUrl || 'ADMIN_PUBLIC_URL не задан'}</code>
          </p>
          <div className="grid lg:grid-cols-3 gap-3">
            {APPS.map((app) => (
              <AppKeysForm key={app.network} app={app} view={view} onSaved={saved} />
            ))}
          </div>
          <ProxyForm key={view.proxy.name ?? 'none'} view={view} onSaved={saved} />
          {view.log.length > 0 && (
            <div className="flex flex-col gap-0.5 text-xs text-gray-400">
              <span className="text-gray-300">Изменения</span>
              {view.log.slice(0, 10).map((entry, i) => (
                <span key={i}>
                  {formatTime(entry.at)} — {entry.text}
                </span>
              ))}
            </div>
          )}
        </>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// New publication

/** Value of a datetime-local input, an hour from now */
export const inAnHour = () => {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  d.setSeconds(0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

export const usable = (status: SocialStatus, network: Network) => !!status.networks[network].account && !status.networks[network].account!.needsReconnect;

/** VK linked with the community's own key (src/social/vk.ts): text posts only */
const vkGroupKey = (status: SocialStatus) => status.networks.vk.account?.extra.mode === 'group';

/** Whether a network can take this kind now */
export const canTake = (status: SocialStatus, network: Network, kind: Kind) => usable(status, network) && !(network === 'vk' && kind !== 'post' && vkGroupKey(status));

/** What the networks will think of this video, before it is sent */
export function videoWarnings(kind: Kind, media: MediaRecord, networks: Network[], creator: CreatorInfo | null): string[] {
  const warnings: string[] = [];
  const vertical = media.width && media.height ? media.height > media.width : null;
  const duration = media.duration ?? 0;
  if (kind === 'short' && vertical === false) warnings.push('Видео не вертикальное: Shorts, Reels и TikTok ждут 9:16');
  if (kind === 'video' && vertical === true) warnings.push('Видео вертикальное: может, это «Короткое видео»?');
  if (kind === 'short' && networks.includes('youtube') && duration > 180) warnings.push('YouTube: Shorts — до 3 минут, длиннее будет обычным видео');
  if (kind === 'short' && networks.includes('instagram') && duration > 900) warnings.push('Instagram: Reels через API — до 15 минут');
  if (networks.includes('tiktok') && creator && duration > creator.maxDurationSec) warnings.push(`TikTok: этому аккаунту можно до ${creator.maxDurationSec} с`);
  if (networks.includes('telegram') && media.size > TELEGRAM_MAX_BYTES) warnings.push('Telegram: бот отправляет файлы до 50 МБ, уберите Telegram');
  return warnings;
}

/** What TikTok will label the video with, from the disclosure choices (null: not disclosed) */
function disclosureLabel(options: PostOptions): string | null {
  if (options.tiktokBrandContent) return '«Paid partnership» (оплаченное партнёрство)';
  if (options.tiktokBrandOrganic) return '«Promotional content» (продвижение)';
  return null;
}

export function TikTokOptions({
  options,
  setOptions,
  creator,
  error,
  disclose,
  setDisclose,
}: {
  options: PostOptions;
  setOptions: (o: PostOptions) => void;
  creator: CreatorInfo | null;
  error: string | null;
  disclose: boolean;
  setDisclose: (on: boolean) => void;
}) {
  if (error) return <p className="text-xs text-red-400">{error}</p>;
  if (!creator) return <p className="text-xs text-gray-400">TikTok: загрузка настроек аккаунта…</p>;
  const toggle = (key: 'tiktokComments' | 'tiktokDuet' | 'tiktokStitch', disabled: boolean, label: string) => (
    <label className={`flex items-center gap-2 ${disabled ? 'opacity-40' : ''}`}>
      <input type="checkbox" disabled={disabled} checked={!disabled && options[key] !== false} onChange={(e) => setOptions({ ...options, [key]: e.target.checked })} />
      {label}
    </label>
  );
  return (
    <div className="flex flex-col gap-2 text-sm bg-gray-900/50 rounded-md p-3">
      <span className="text-gray-300">
        TikTok: публикация от <b>{creator.nickname}</b> (@{creator.username})
      </span>
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2">
          Кто увидит
          <select className={inline} value={options.tiktokPrivacy ?? ''} onChange={(e) => setOptions({ ...options, tiktokPrivacy: e.target.value || undefined })}>
            <option value="">— выберите —</option>
            {creator.privacyOptions.map((p) => (
              // Branded content can't be private (TikTok's rule)
              <option key={p} value={p} disabled={p === 'SELF_ONLY' && !!options.tiktokBrandContent}>
                {TIKTOK_PRIVACY[p] ?? p}
                {p === 'SELF_ONLY' && options.tiktokBrandContent ? ' (недоступно для брендированного контента)' : ''}
              </option>
            ))}
          </select>
        </label>
        {toggle('tiktokComments', creator.commentDisabled, 'Комментарии')}
        {toggle('tiktokDuet', creator.duetDisabled, 'Дуэты')}
        {toggle('tiktokStitch', creator.stitchDisabled, 'Склейки')}
      </div>
      {/* Commercial content disclosure, as TikTok's posting rules require */}
      <div className="flex flex-col gap-1.5 border-t border-gray-700 pt-2">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={disclose}
            onChange={(e) => {
              setDisclose(e.target.checked);
              if (!e.target.checked) setOptions({ ...options, tiktokBrandOrganic: false, tiktokBrandContent: false });
            }}
          />
          Раскрыть коммерческий контент (Disclose video content)
        </label>
        {disclose && (
          <div className="flex flex-col gap-1 pl-6">
            <span className="text-xs text-gray-400">Отметьте, что продвигает видео. Можно оба варианта.</span>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={!!options.tiktokBrandOrganic} onChange={(e) => setOptions({ ...options, tiktokBrandOrganic: e.target.checked })} />
              Ваш бренд (Your brand) — вы продвигаете себя или свой бизнес
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={!!options.tiktokBrandContent}
                onChange={(e) =>
                  setOptions({
                    ...options,
                    tiktokBrandContent: e.target.checked,
                    // Branded content can't stay private
                    tiktokPrivacy: e.target.checked && options.tiktokPrivacy === 'SELF_ONLY' ? undefined : options.tiktokPrivacy,
                  })
                }
              />
              Брендированный контент (Branded content) — оплаченное сотрудничество с брендом
            </label>
            {disclosureLabel(options) && <span className="text-xs text-amber-300">Видео получит пометку {disclosureLabel(options)}.</span>}
          </div>
        )}
      </div>
      <span className="text-xs text-gray-500">
        {options.tiktokBrandContent
          ? "Публикуя, вы соглашаетесь с Branded Content Policy и Music Usage Confirmation TikTok (By posting, you agree to TikTok's Branded Content Policy and Music Usage Confirmation)."
          : "Публикуя, вы соглашаетесь с Music Usage Confirmation TikTok (By posting, you agree to TikTok's Music Usage Confirmation)."}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Profiles (Telegram and VK: the others don't allow it through their APIs)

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

// ---------------------------------------------------------------------------------------------
// Queue: publications that haven't gone out everywhere (made from the plan, or earlier and by scripts)

const TARGET_LABELS: Record<Target['status'], { text: string; color: string }> = {
  scheduled: { text: 'Запланировано', color: 'text-sky-300' },
  publishing: { text: 'Отправляется…', color: 'text-amber-300' },
  processing: { text: 'Обрабатывается сетью…', color: 'text-amber-300' },
  published: { text: 'Опубликовано', color: 'text-emerald-400' },
  failed: { text: 'Ошибка', color: 'text-red-400' },
};
const KIND_LABELS: Record<Kind, string> = { video: 'Видео', short: 'Короткое видео', post: 'Пост' };

/** The plan's column a publication fills (src/plan.ts channelOf) */
const planChannel = (network: Network, kind: Kind) => (network === 'youtube' && kind === 'short' ? 'shorts' : network);

function QueueCard() {
  const [posts, setPosts] = useState<Post[]>([]);
  const [plan, setPlan] = useState<Map<number, string>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    api<Post[]>('/api/admin/social/posts')
      .then((all) => setPosts(all.filter((p) => Object.values(p.targets).some((t) => t && t.status !== 'published'))))
      .catch((err) => setError(message(err)));
    api<PlanItem[]>('/api/admin/plan')
      .then((items) => setPlan(new Map(items.map((i) => [i.id, i.title]))))
      .catch(() => {});
  }, []);
  useEffect(load, [load]);
  // While something is being sent, the list follows it (the networks' processing is checked every minute)
  const moving = posts.some((p) => Object.values(p.targets).some((t) => t && (t.status === 'publishing' || t.status === 'processing' || (t.status === 'scheduled' && p.publishAt <= Date.now()))));
  useEffect(() => {
    if (!moving) return;
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [moving, load]);

  const act = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      load();
    } catch (err) {
      setError(message(err));
    }
  };
  const retry = (post: Post) => act(() => api(`/api/admin/social/posts/${post.id}/retry`, { method: 'POST' }));
  const remove = (post: Post) => {
    const networks = Object.keys(post.targets) as Network[];
    // A plan cell's own publication goes back to its draft; anything else is deleted
    if (post.planId && networks.length === 1) {
      if (!confirm('Отменить публикацию? Материалы вернутся в черновик ячейки плана.')) return;
      return act(() => api(`/api/admin/plan/${post.planId}/cells/${planChannel(networks[0], post.kind)}/cancel`, { method: 'POST', body: {} }));
    }
    if (!confirm('Удалить публикацию?')) return;
    return act(() => api(`/api/admin/social/posts/${post.id}`, { method: 'DELETE' }));
  };

  return (
    <Card title="Очередь" actions={<button className={button} onClick={load}>Обновить</button>}>
      <ErrorBox text={error} />
      {posts.length === 0 && <p className="text-sm text-gray-500">Очередь пуста: всё, что запланировано, вышло</p>}
      <div className="flex flex-col divide-y divide-gray-700">
        {posts.map((post) => {
          const targets = ORDER.filter((n) => post.targets[n]).map((n) => [n, post.targets[n]!] as const);
          const failed = targets.some(([, t]) => t.status === 'failed');
          const removable = targets.every(([, t]) => t.status === 'scheduled' || t.status === 'failed');
          return (
            <div key={post.id} className="py-2.5 flex flex-col gap-1 text-sm">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-400">
                <span className="text-gray-300">{KIND_LABELS[post.kind]}</span>
                <span>{formatTime(post.publishAt)}</span>
                {post.planId && <span>План: {plan.get(post.planId) ?? `#${post.planId}`}</span>}
                <span className="ml-auto flex gap-3">
                  {failed && (
                    <button className="text-sky-400 hover:underline" onClick={() => retry(post)}>
                      Повторить
                    </button>
                  )}
                  {removable && (
                    <button className="text-gray-400 hover:text-red-300" onClick={() => remove(post)}>
                      Отменить
                    </button>
                  )}
                </span>
              </div>
              <p className="text-gray-200 truncate">{post.title || post.text.split('\n')[0] || post.media?.name || '—'}</p>
              <div className="flex flex-col gap-0.5 text-xs">
                {targets.map(([network, target]) => (
                  <span key={network} className={TARGET_LABELS[target.status].color}>
                    {NETWORK_LABELS[network]}: {TARGET_LABELS[target.status].text}
                    {target.error && <span className={target.status === 'failed' ? 'text-red-300' : 'text-gray-400'}> — {target.error}</span>}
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

/** The result of a network's login page, passed back in the address; shown once */
function useLoginResult(): string | null {
  const [result] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const connected = params.get('connected') as Network | null;
    const failure = params.get('social_error');
    if (connected || failure) window.history.replaceState(null, '', `${window.location.pathname}${window.location.hash}`);
    if (failure) return `error:${failure}`;
    return connected ? `ok:${NETWORK_LABELS[connected] ?? connected} подключён` : null;
  });
  return result;
}

export function SocialPage() {
  const [status, setStatus] = useState<SocialStatus | null>(null);
  const [history, setHistory] = useState<Partial<Record<Network, NetworkHistory>>>({});
  const [error, setError] = useState<string | null>(null);
  const login = useLoginResult();

  const loadStatus = useCallback(() => {
    api<SocialStatus>('/api/admin/social/status').then(setStatus).catch((err) => setError(message(err)));
  }, []);
  // The cards' charts: the linked networks' daily numbers (today's are taken on the first visit of the day)
  const loadHistory = useCallback(() => {
    api<Partial<Record<Network, NetworkHistory>>>('/api/admin/social/history?days=30')
      .then(setHistory)
      .catch(() => setHistory({}));
  }, []);
  useEffect(() => {
    loadStatus();
    loadHistory();
  }, [loadStatus, loadHistory]);
  const reload = useCallback(() => {
    loadStatus();
    loadHistory();
  }, [loadStatus, loadHistory]);

  if (error) return <ErrorBox text={error} />;
  if (!status) return <p className="text-gray-400">Загрузка…</p>;
  const linked = (network: Network) => usable(status, network);

  return (
    <div className="flex flex-col gap-4">
      {login?.startsWith('ok:') && <p className="bg-emerald-900/30 border border-emerald-800 rounded-md p-3 text-sm text-emerald-200">{login.slice(3)}</p>}
      {login?.startsWith('error:') && <ErrorBox text={login.slice(6)} />}
      <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {ORDER.map((network) => (
          <ConnectionCard key={network} network={network} info={status.networks[network]} history={history[network]} reload={reload} />
        ))}
      </div>
      <KeysCard onChanged={loadStatus} />
      <p className="text-sm text-gray-400">Публикации готовятся и выходят из вкладки «План»: в карточке запланированной ячейки.</p>
      <QueueCard />
      {(linked('telegram') || (linked('vk') && !vkGroupKey(status))) && (
        <div className="grid lg:grid-cols-2 gap-4">
          {linked('telegram') && <TelegramProfileCard />}
          {linked('vk') && !vkGroupKey(status) && <VkProfileCard />}
        </div>
      )}
    </div>
  );
}
