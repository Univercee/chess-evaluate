import { ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { AccountView } from '../../src/social/accounts';
import type { PostOptions } from '../../src/social/adapter';
import type { Kind, Network } from '../../src/social/common';
import type { PlanItem } from '../../src/plan';
import type { MediaRecord } from '../../src/social/media';
import type { Post, Target } from '../../src/social/posts';
import type { SocialStatus } from '../../src/social/routes';
import type { ProxyCheck, SettingsView } from '../../src/social/settings';
import type { ChannelStats, TelegramStats } from '../../src/social/stats';
import type { TelegramProfile } from '../../src/social/telegram';
import type { CreatorInfo } from '../../src/social/tiktok';
import type { VkProfile, VkStats } from '../../src/social/vk';
import { api, uploadFile } from './api';

/**
 * Social networks: linking the accounts (YouTube, TikTok, Instagram through their login pages,
 * Telegram and VK with a token), publishing by kind (video, short video, post) now or at a time, the
 * queue, the Telegram and VK profiles, and statistics.
 */

const NETWORK_LABELS: Record<Network, string> = { youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram', telegram: 'Telegram', vk: 'ВКонтакте' };
const ORDER: Network[] = ['youtube', 'tiktok', 'instagram', 'telegram', 'vk'];
const KIND_LABELS: Record<Kind, string> = { video: 'Видео', short: 'Короткое видео', post: 'Пост' };
const KIND_HINTS: Record<Kind, string> = {
  video: 'Горизонтальное видео: YouTube, Telegram, ВКонтакте',
  short: 'Вертикальное видео: TikTok, Reels, Shorts, ВКонтакте, Telegram',
  post: 'Текст и фото: Instagram, Telegram, ВКонтакте',
};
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
const GRID = '#374151';
const AXIS_TICK = { fill: '#9ca3af', fontSize: 12 };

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

function ConnectionCard({ network, info, reload }: { network: Network; info: SocialStatus['networks'][Network]; reload: () => void }) {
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

function Composer({ status, onCreated }: { status: SocialStatus; onCreated: () => void }) {
  const [kind, setKind] = useState<Kind>('post');
  const available = status.kinds[kind].filter((n) => canTake(status, n, kind));
  const [chosen, setChosen] = useState<Record<Kind, Network[]>>(() => ({
    video: status.kinds.video.filter((n) => canTake(status, n, 'video')),
    short: status.kinds.short.filter((n) => canTake(status, n, 'short')),
    post: status.kinds.post.filter((n) => canTake(status, n, 'post')),
  }));
  const networks = chosen[kind].filter((n) => available.includes(n));
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [media, setMedia] = useState<MediaRecord | null>(null);
  const [cover, setCover] = useState<MediaRecord | null>(null);
  const [options, setOptions] = useState<PostOptions>({ youtubePrivacy: 'public' });
  const [creator, setCreator] = useState<CreatorInfo | null>(null);
  const [disclose, setDisclose] = useState(false);
  const [creatorError, setCreatorError] = useState<string | null>(null);
  const [when, setWhen] = useState<'now' | 'later'>('now');
  const [at, setAt] = useState(inAnHour);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // The content plan's post it belongs to (its cells are filled when it is published)
  const [plan, setPlan] = useState<PlanItem[]>([]);
  const [planId, setPlanId] = useState<number | null>(null);
  useEffect(() => {
    api<PlanItem[]>('/api/admin/plan')
      .then((items) => setPlan(items.filter((item) => !item.cancelled && Object.values(item.cells).some((c) => c.state === 'planned' || c.state === 'overdue'))))
      .catch(() => setPlan([]));
  }, []);

  const tiktok = networks.includes('tiktok');
  useEffect(() => {
    if (!tiktok || creator) return;
    api<CreatorInfo>('/api/admin/social/tiktok/creator')
      .then(setCreator)
      .catch((err) => setCreatorError(message(err)));
  }, [tiktok, creator]);

  const switchKind = (next: Kind) => {
    setKind(next);
    // A photo doesn't fit a video and back
    if (media && isVideo(media.type) !== (next !== 'post')) setMedia(null);
    // A video's cover may be a PNG, a Reel's is JPEG
    setCover(null);
  };
  const toggle = (network: Network) =>
    setChosen((all) => ({ ...all, [kind]: all[kind].includes(network) ? all[kind].filter((n) => n !== network) : [...all[kind], network] }));

  // A video's cover goes to YouTube and Telegram, a short's to Instagram Reels only
  const coverUsed = !!cover && (kind === 'video' || (kind === 'short' && networks.includes('instagram')));

  const counters = networks.map((network) => {
    const sent = network === 'youtube' ? text.trim() : [kind === 'post' ? '' : title.trim(), text.trim()].filter(Boolean).join('\n\n');
    const limit = media ? LIMITS[network].caption : LIMITS[network].text;
    return { network, length: sent.length, limit };
  });
  const warnings = useMemo(() => (media && isVideo(media.type) ? videoWarnings(kind, media, networks, creator) : []), [kind, media, networks, creator]);
  const missing = [
    !networks.length && 'выберите сети',
    kind !== 'post' && !media && 'загрузите видео',
    kind === 'post' && !media && !text.trim() && 'нужен текст или фото',
    kind === 'post' && networks.includes('instagram') && !media && 'Instagram: нужно фото',
    kind !== 'post' && networks.includes('youtube') && !title.trim() && 'YouTube: нужно название',
    tiktok && !options.tiktokPrivacy && 'TikTok: выберите, кто увидит',
    tiktok && disclose && !options.tiktokBrandOrganic && !options.tiktokBrandContent && 'TikTok: отметьте, что продвигает видео',
    counters.some((c) => c.length > c.limit) && 'текст длиннее лимита',
  ].filter(Boolean) as string[];

  const submit = async () => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const publishAt = when === 'later' ? new Date(at).getTime() : null;
      await api<Post>('/api/admin/social/posts', {
        method: 'POST',
        body: { kind, title: kind === 'post' ? '' : title, text, mediaId: media?.id ?? null, coverId: coverUsed ? cover!.id : null, networks, options, publishAt, planId },
      });
      setTitle('');
      setText('');
      setMedia(null);
      setCover(null);
      setPlanId(null);
      setDone(when === 'later' ? `Запланировано на ${formatTime(publishAt!)}` : 'Публикуется…');
      onCreated();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Новая публикация">
      <div className="flex flex-wrap items-center gap-2">
        {(['video', 'short', 'post'] as const).map((k) => (
          <button key={k} className={`${button} ${k === kind ? '!bg-sky-700 text-white' : ''}`} onClick={() => switchKind(k)}>
            {KIND_LABELS[k]}
          </button>
        ))}
        <span className="text-xs text-gray-400 ml-2">{KIND_HINTS[kind]}</span>
      </div>

      <div className="flex flex-wrap items-center gap-4 text-sm">
        {status.kinds[kind].map((network) => {
          const ok = canTake(status, network, kind);
          const why = !usable(status, network) ? 'Не подключён' : 'Ключ сообщества не умеет загружать видео';
          return (
            <label key={network} className={`flex items-center gap-2 ${ok ? '' : 'opacity-40'}`} title={ok ? undefined : why}>
              <input type="checkbox" disabled={!ok} checked={networks.includes(network)} onChange={() => toggle(network)} />
              {NETWORK_LABELS[network]}
            </label>
          );
        })}
      </div>

      {kind !== 'post' && (
        <label className="flex flex-col gap-1 text-sm text-gray-300">
          <span>
            Название <span className="text-xs text-gray-500">{title.trim().length} / 100{kind === 'short' && networks.includes('youtube') ? ' · YouTube добавит #Shorts' : ''}</span>
          </span>
          <input className={field} value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} />
        </label>
      )}
      <textarea className={`${field} min-h-32`} value={text} onChange={(e) => setText(e.target.value)} placeholder={kind === 'post' ? 'Текст поста' : 'Описание'} />
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-400">
        {counters.map(({ network, length, limit }) => (
          <span key={network} className={length > limit ? 'text-red-400' : ''}>
            {NETWORK_LABELS[network]}: {length} / {limit}
            {media && network === 'telegram' ? ' (подпись к файлу)' : ''}
          </span>
        ))}
      </div>

      <FilePicker
        label={kind === 'post' ? 'Фото' : 'Видео'}
        accept={kind === 'post' ? 'image/jpeg,image/png,image/webp' : 'video/mp4,video/webm,video/quicktime'}
        jpeg={kind === 'post'}
        media={media}
        onUploaded={setMedia}
        onClear={() => setMedia(null)}
      />
      {media && <MediaPreview media={media} />}
      {kind === 'video' && (
        <FilePicker label="Обложка (YouTube, Telegram)" accept="image/jpeg,image/png" media={cover} onUploaded={setCover} onClear={() => setCover(null)} />
      )}
      {kind === 'short' && networks.includes('instagram') && (
        <FilePicker label="Обложка Reels (Instagram)" accept="image/jpeg,image/png,image/webp" jpeg media={cover} onUploaded={setCover} onClear={() => setCover(null)} />
      )}
      {kind === 'post' && media && networks.includes('vk') && vkGroupKey(status) && (
        <p className="text-xs text-amber-300">ВКонтакте: уйдёт только текст — ключ сообщества не умеет загружать фото</p>
      )}
      {warnings.map((w) => (
        <p key={w} className="text-xs text-amber-300">
          {w}
        </p>
      ))}

      {kind !== 'post' && networks.includes('youtube') && (
        <label className="flex items-center gap-2 text-sm">
          YouTube: доступ
          <select className={inline} value={options.youtubePrivacy ?? 'public'} onChange={(e) => setOptions({ ...options, youtubePrivacy: e.target.value as PostOptions['youtubePrivacy'] })}>
            <option value="public">Открытый</option>
            <option value="unlisted">По ссылке</option>
            <option value="private">Ограниченный</option>
          </select>
          <span className="text-xs text-gray-500">Пока Google не проверил проект, видео будут ограниченными</span>
        </label>
      )}
      {kind === 'short' && tiktok && <TikTokOptions options={options} setOptions={setOptions} creator={creator} error={creatorError} disclose={disclose} setDisclose={setDisclose} />}

      {plan.length > 0 && (
        <label className="flex items-center gap-2 text-sm">
          Пост из плана
          <select className={inline} value={planId ?? ''} onChange={(e) => setPlanId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">— не из плана —</option>
            {plan.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
                {item.plannedDate ? ` · ${formatDay(item.plannedDate)}` : ''}
              </option>
            ))}
          </select>
          <span className="text-xs text-gray-500">Ячейки плана отметятся сами</span>
        </label>
      )}

      <div className="flex flex-wrap items-center gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input type="radio" checked={when === 'now'} onChange={() => setWhen('now')} />
          Сейчас
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" checked={when === 'later'} onChange={() => setWhen('later')} />
          Запланировать
        </label>
        {when === 'later' && <input type="datetime-local" className={inline} value={at} onChange={(e) => setAt(e.target.value)} />}
        {missing.length > 0 && <span className="text-xs text-gray-500">{missing.join(' · ')}</span>}
        <button className={`${primary} ml-auto`} disabled={busy || missing.length > 0} onClick={submit}>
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
  scheduled: { text: 'Запланировано', color: 'text-sky-300' },
  publishing: { text: 'Отправляется…', color: 'text-amber-300' },
  processing: { text: 'Обрабатывается сетью…', color: 'text-amber-300' },
  published: { text: 'Опубликовано', color: 'text-emerald-400' },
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
      {posts.length === 0 && <p className="text-sm text-gray-500">Публикаций пока нет</p>}
      <div className="flex flex-col divide-y divide-gray-700">
        {posts.map((post) => {
          const targets = ORDER.filter((n) => post.targets[n]).map((n) => [n, post.targets[n]!] as const);
          const anyFailed = targets.some(([, t]) => t.status === 'failed');
          const deletable = targets.every(([, t]) => t.status === 'scheduled' || t.status === 'failed');
          return (
            <div key={post.id} className="py-3 flex flex-col gap-1.5">
              <div className="flex items-center gap-3 text-xs text-gray-400">
                <span className="text-gray-300">{KIND_LABELS[post.kind]}</span>
                <span>{formatTime(post.publishAt)}</span>
                {post.media && (
                  <span className="truncate">
                    {post.media.name} · {formatSize(post.media.size)}
                  </span>
                )}
                <span className="ml-auto flex gap-3 shrink-0">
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
              {post.title && <p className="text-sm font-semibold text-white">{post.title}</p>}
              <p className="text-sm text-gray-200 whitespace-pre-wrap line-clamp-3">{post.text || (post.title ? '' : '—')}</p>
              <div className="flex flex-col gap-0.5 text-xs">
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
                    {target.warning && <span className="text-amber-300"> — {target.warning}</span>}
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

function Totals({ items }: { items: { label: string; value: number }[] }) {
  return (
    <div className="grid grid-cols-3 gap-3">
      {items.map(({ label, value }) => (
        <div key={label}>
          <div className="text-xs text-gray-400">{label}</div>
          <div className="text-2xl font-bold text-white tabular-nums">{formatNumber(value)}</div>
        </div>
      ))}
    </div>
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
          <Chart data={stats.byDay} series={[{ key: 'followers', label: 'Подписчики', color: '#60a5fa' }]} />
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
          <Totals
            items={
              stats.limited
                ? [{ label: 'Участники', value: stats.members }]
                : [
                    { label: 'Участники', value: stats.members },
                    { label: 'Вступили', value: sum('subscribed') },
                    { label: 'Вышли', value: sum('unsubscribed') },
                  ]
            }
          />
          {stats.limited ? (
            <p className="text-xs text-gray-500">
              Охват, посетители, вступления и выходы доступны только с токеном администратора: ключ сообщества их не отдаёт. Число участников записывается раз в сутки.
            </p>
          ) : (
            <Chart
              data={stats.byDay}
              series={[
                { key: 'reach', label: 'Охват', color: '#60a5fa' },
                { key: 'visitors', label: 'Посетители', color: '#f59e0b' },
              ]}
            />
          )}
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

/** YouTube, TikTok, Instagram: account totals, followers by day, our publications' numbers */
function ChannelStatsCard({ network }: { network: 'youtube' | 'tiktok' | 'instagram' }) {
  const [stats, setStats] = useState<ChannelStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(
    (refresh = false) => {
      setError(null);
      api<ChannelStats>(`/api/admin/social/stats/${network}?days=90${refresh ? '&refresh=1' : ''}`)
        .then(setStats)
        .catch((err) => setError(message(err)));
    },
    [network]
  );
  useEffect(() => load(), [load]);
  const cell = (n: number | null) => (n === null ? '—' : formatNumber(n));
  return (
    <Card title={NETWORK_LABELS[network]} actions={<button className={button} onClick={() => load(true)}>Обновить</button>}>
      <ErrorBox text={error} />
      {stats && (
        <>
          <Totals items={stats.totals} />
          <Chart data={stats.byDay} series={[{ key: 'followers', label: 'Подписчики', color: '#60a5fa' }]} />
          {stats.posts.length > 0 && (
            <table className="w-full text-sm">
              <thead className="text-xs text-gray-400 text-left">
                <tr>
                  <th className="font-normal py-1">Опубликовано отсюда</th>
                  {network !== 'instagram' && <th className="font-normal text-right">Просмотры</th>}
                  <th className="font-normal text-right">Лайки</th>
                  <th className="font-normal text-right">Комментарии</th>
                </tr>
              </thead>
              <tbody>
                {stats.posts.map((post, i) => (
                  <tr key={i} className="border-t border-gray-700">
                    <td className="py-1.5 pr-3 max-w-0 w-full">
                      {post.url ? (
                        <a href={post.url} target="_blank" rel="noreferrer" className="block truncate text-gray-200 hover:text-sky-300">
                          {new Date(post.at).toLocaleDateString('ru-RU')} · {post.title}
                        </a>
                      ) : (
                        <span className="block truncate text-gray-200">
                          {new Date(post.at).toLocaleDateString('ru-RU')} · {post.title}
                        </span>
                      )}
                    </td>
                    {network !== 'instagram' && <td className="text-right tabular-nums text-gray-300 pl-3">{cell(post.views)}</td>}
                    <td className="text-right tabular-nums text-gray-300 pl-3">{cell(post.likes)}</td>
                    <td className="text-right tabular-nums text-gray-300 pl-3">{cell(post.comments)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="text-xs text-gray-500">Данные на {new Date(stats.fetchedAt).toLocaleTimeString('ru-RU')} (кэш 10 минут); подписчики записываются раз в сутки</p>
        </>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------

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
  const [posts, setPosts] = useState<Post[]>([]);
  const [error, setError] = useState<string | null>(null);
  const login = useLoginResult();

  const loadStatus = useCallback(() => {
    api<SocialStatus>('/api/admin/social/status').then(setStatus).catch((err) => setError(message(err)));
  }, []);
  const loadPosts = useCallback(() => {
    api<Post[]>('/api/admin/social/posts').then(setPosts).catch((err) => setError(message(err)));
  }, []);
  useEffect(() => {
    loadStatus();
    loadPosts();
  }, [loadStatus, loadPosts]);
  // While something is being published, the list follows it (the networks' processing is checked every minute)
  const pending = posts.some((p) => Object.values(p.targets).some((t) => t.status === 'publishing' || t.status === 'processing' || (t.status === 'scheduled' && p.publishAt <= Date.now())));
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(loadPosts, 5000);
    return () => clearInterval(timer);
  }, [pending, loadPosts]);

  if (error) return <ErrorBox text={error} />;
  if (!status) return <p className="text-gray-400">Загрузка…</p>;
  const linked = (network: Network) => usable(status, network);

  return (
    <div className="flex flex-col gap-4">
      {login?.startsWith('ok:') && <p className="bg-emerald-900/30 border border-emerald-800 rounded-md p-3 text-sm text-emerald-200">{login.slice(3)}</p>}
      {login?.startsWith('error:') && <ErrorBox text={login.slice(6)} />}
      <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {ORDER.map((network) => (
          <ConnectionCard key={network} network={network} info={status.networks[network]} reload={loadStatus} />
        ))}
      </div>
      <KeysCard onChanged={loadStatus} />
      {ORDER.some(linked) ? (
        <Composer key={ORDER.filter(linked).join()} status={status} onCreated={loadPosts} />
      ) : (
        <Card title="Новая публикация">
          <p className="text-sm text-gray-400">Подключите хотя бы одну сеть.</p>
        </Card>
      )}
      <Posts posts={posts} reload={loadPosts} />
      <div className="grid lg:grid-cols-2 gap-4">
        {linked('telegram') && <TelegramProfileCard />}
        {linked('vk') && !vkGroupKey(status) && <VkProfileCard />}
        {linked('youtube') && <ChannelStatsCard network="youtube" />}
        {linked('tiktok') && <ChannelStatsCard network="tiktok" />}
        {linked('instagram') && <ChannelStatsCard network="instagram" />}
        {linked('telegram') && <TelegramStatsCard />}
        {linked('vk') && <VkStatsCard />}
      </div>
    </div>
  );
}
