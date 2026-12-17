import type { Account } from './accounts.js';
import type { Adapter, LinkedAccount, PublishContext, PublishResult } from './adapter.js';
import { withTitle } from './adapter.js';
import { isVideo, SocialError, StoredFile, TELEGRAM_MAX_BYTES, TIMEOUT_MS, UPLOAD_TIMEOUT_MS } from './common.js';
import { fileBlob } from './media.js';
import { formData, request } from './http.js';

/**
 * Telegram channel through the Bot API: the bot is an administrator of the channel (with "post
 * messages" and "change channel info"); its token and the channel are typed into the panel. The
 * Bot API has no scheduled posts, so posts.ts keeps the queue; and no view counts (those need a
 * user account, MTProto), so the statistics are the subscriber count, recorded daily (stats.ts).
 */
const API = 'https://api.telegram.org';

export interface TelegramChannel {
  token: string;
  /** @username or the numeric id */
  channel: string;
}

export const telegramChannel = (account: Account): TelegramChannel => ({ token: account.tokens.access, channel: account.extra.channel ?? account.accountId });

type Params = Record<string, string | number | boolean | undefined>;
type Files = Record<string, StoredFile>;

async function call<T>({ token }: TelegramChannel, method: string, params: Params = {}, files?: Files): Promise<T> {
  let body: BodyInit;
  let headers: HeadersInit | undefined;
  if (files) {
    const form = formData('telegram');
    for (const [key, value] of Object.entries(params)) if (value !== undefined) form.append(key, String(value));
    for (const [field, file] of Object.entries(files)) form.append(field, await fileBlob(file), file.name);
    body = form;
  } else {
    body = JSON.stringify(Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined)));
    headers = { 'Content-Type': 'application/json' };
  }
  const response = await request('telegram', `${API}/bot${token}/${method}`, { method: 'POST', headers, body, timeout: files ? UPLOAD_TIMEOUT_MS : TIMEOUT_MS });
  const data = (await response.json().catch(() => null)) as { ok?: boolean; result?: T; description?: string } | null;
  if (!data?.ok) {
    const reason =
      response.status === 401
        ? 'токен бота недействителен'
        : response.status === 403
          ? 'бот не администратор канала или у него нет нужных прав'
          : response.status === 413
            ? 'файл больше 50 МБ'
            : data?.description ?? `HTTP ${response.status}`;
    throw new SocialError(`Telegram: ${reason}`, 502);
  }
  return data.result as T;
}

interface Chat {
  id: number;
  title?: string;
  description?: string;
  username?: string;
  type: string;
  photo?: { small_file_id: string; big_file_id: string };
}

/** The largest avatar kept (the small one Telegram gives is 160 × 160, a few KB) */
const AVATAR_MAX_BYTES = 200 * 1024;

/**
 * The channel's avatar as a data URL, for the panel's card. Telegram's file links carry the bot's
 * token, so the server downloads the small photo through the bot and keeps the picture itself; the
 * token never reaches the browser. Null when the channel has no photo.
 */
export async function telegramAvatar(channel: TelegramChannel, chat?: Chat): Promise<string | null> {
  const info = chat ?? (await call<Chat>(channel, 'getChat', { chat_id: channel.channel }));
  const fileId = info.photo?.small_file_id;
  if (!fileId) return null;
  const file = await call<{ file_path?: string }>(channel, 'getFile', { file_id: fileId });
  if (!file.file_path) return null;
  const response = await request('telegram', `${API}/file/bot${channel.token}/${file.file_path}`);
  if (!response.ok) return null;
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length || bytes.length > AVATAR_MAX_BYTES) return null;
  const type = file.file_path.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
  return `data:${type};base64,${bytes.toString('base64')}`;
}

/** Checks the bot and its rights in the channel: the account to save */
export async function linkTelegram(token: string, channel: string): Promise<LinkedAccount> {
  const target: TelegramChannel = { token, channel };
  const bot = await call<{ id: number; username: string }>(target, 'getMe');
  const chat = await call<Chat>(target, 'getChat', { chat_id: channel });
  if (chat.type !== 'channel') throw new SocialError('Telegram: это не канал', 400);
  const member = await call<{ status: string; can_post_messages?: boolean }>(target, 'getChatMember', { chat_id: channel, user_id: bot.id });
  if (member.status !== 'administrator' || member.can_post_messages === false) {
    throw new SocialError(`Telegram: сделайте @${bot.username} администратором канала с правом публикации`, 400);
  }
  return {
    accountId: String(chat.id),
    name: chat.title ?? channel,
    url: chat.username ? `https://t.me/${chat.username}` : null,
    // A missing or unreadable avatar doesn't stop the linking
    avatar: await telegramAvatar(target, chat).catch(() => null),
    tokens: { access: token },
    expiresAt: null,
    // The @username keeps working if the bot is re-added; the numeric id for private channels
    extra: { channel: chat.username ? `@${chat.username}` : String(chat.id), bot: bot.username },
  };
}

export interface TelegramProfile {
  title: string;
  description: string;
  username: string | null;
  members: number;
}

export async function telegramProfile(channel: TelegramChannel): Promise<TelegramProfile> {
  const [chat, members] = await Promise.all([
    call<Chat>(channel, 'getChat', { chat_id: channel.channel }),
    call<number>(channel, 'getChatMemberCount', { chat_id: channel.channel }),
  ]);
  return { title: chat.title ?? '', description: chat.description ?? '', username: chat.username ?? null, members };
}

export async function telegramMembers(channel: TelegramChannel): Promise<number> {
  return call<number>(channel, 'getChatMemberCount', { chat_id: channel.channel });
}

/** Changes the fields given; the title and description only when they differ (Telegram rejects "not modified") */
export async function updateTelegramProfile(channel: TelegramChannel, update: { title?: string; description?: string; photo?: StoredFile }) {
  const current = await telegramProfile(channel);
  if (update.title !== undefined && update.title !== current.title) {
    await call(channel, 'setChatTitle', { chat_id: channel.channel, title: update.title });
  }
  if (update.description !== undefined && update.description !== current.description) {
    await call(channel, 'setChatDescription', { chat_id: channel.channel, description: update.description });
  }
  if (update.photo) await call(channel, 'setChatPhoto', { chat_id: channel.channel }, { photo: update.photo });
}

export const telegramAdapter: Adapter = {
  /** A post (text, or a photo with a caption) or a video with its title and text as the caption */
  async publish({ account, publication }: PublishContext): Promise<PublishResult> {
    const channel = telegramChannel(account);
    const chat = { chat_id: channel.channel };
    const { media } = publication;
    // A short's cover is Instagram's (posts.ts)
    const cover = publication.kind === 'video' ? publication.cover : null;
    const text = withTitle(publication);
    if (media && media.size > TELEGRAM_MAX_BYTES) throw new SocialError('Telegram: бот может отправить файл не больше 50 МБ', 400);
    let message: { message_id: number; chat: { username?: string } };
    if (!media) {
      message = await call(channel, 'sendMessage', { ...chat, text });
    } else if (isVideo(media.type)) {
      const files: Files = { video: media };
      if (cover) files.cover = cover;
      message = await call(
        channel,
        'sendVideo',
        {
          ...chat,
          caption: text || undefined,
          supports_streaming: true,
          width: media.width ?? undefined,
          height: media.height ?? undefined,
          duration: media.duration ? Math.round(media.duration) : undefined,
          cover: cover ? 'attach://cover' : undefined,
        },
        files
      );
    } else {
      message = await call(channel, 'sendPhoto', { ...chat, caption: text || undefined }, { photo: media });
    }
    // Public channels have a link to each post; private ones don't
    const username = message.chat.username;
    return { status: 'published', url: username ? `https://t.me/${username}/${message.message_id}` : null, externalId: String(message.message_id) };
  },
};
