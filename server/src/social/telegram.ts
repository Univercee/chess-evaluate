import { isVideo, MediaFile, SocialError, TIMEOUT_MS, UPLOAD_TIMEOUT_MS } from './common.js';

/**
 * Telegram channel through the Bot API: the bot is an administrator of the channel (with "post
 * messages" and "change channel info"). The token stays on the server. The Bot API has no
 * scheduled posts, so posts.ts keeps the queue; and no view counts (those need a user account,
 * MTProto), so the statistics are the subscriber count, recorded daily (stats.ts).
 */
const API = 'https://api.telegram.org';

export interface TelegramChannel {
  token: string;
  /** @username or the numeric id */
  channel: string;
}

type Params = Record<string, string | number | boolean | undefined>;

async function call<T>({ token }: TelegramChannel, method: string, params: Params = {}, file?: { field: string; media: MediaFile }): Promise<T> {
  let body: BodyInit;
  let headers: HeadersInit | undefined;
  if (file) {
    const form = new FormData();
    for (const [key, value] of Object.entries(params)) if (value !== undefined) form.append(key, String(value));
    form.append(file.field, new Blob([new Uint8Array(file.media.bytes)], { type: file.media.type }), file.media.name);
    body = form;
  } else {
    body = JSON.stringify(Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined)));
    headers = { 'Content-Type': 'application/json' };
  }
  let response: Response;
  try {
    response = await fetch(`${API}/bot${token}/${method}`, {
      method: 'POST',
      headers,
      body,
      signal: AbortSignal.timeout(file ? UPLOAD_TIMEOUT_MS : TIMEOUT_MS),
    });
  } catch {
    throw new SocialError('Telegram: сервер не отвечает', 502);
  }
  const data = (await response.json().catch(() => null)) as { ok?: boolean; result?: T; description?: string } | null;
  if (!data?.ok) {
    const reason =
      response.status === 401
        ? 'токен бота недействителен'
        : response.status === 403
          ? 'бот не администратор канала или у него нет нужных прав'
          : data?.description ?? `HTTP ${response.status}`;
    throw new SocialError(`Telegram: ${reason}`, 502);
  }
  return data.result as T;
}

export interface TelegramProfile {
  title: string;
  description: string;
  username: string | null;
  members: number;
}

export async function telegramProfile(channel: TelegramChannel): Promise<TelegramProfile> {
  const [chat, members] = await Promise.all([
    call<{ title?: string; description?: string; username?: string }>(channel, 'getChat', { chat_id: channel.channel }),
    call<number>(channel, 'getChatMemberCount', { chat_id: channel.channel }),
  ]);
  return { title: chat.title ?? '', description: chat.description ?? '', username: chat.username ?? null, members };
}

export async function telegramMembers(channel: TelegramChannel): Promise<number> {
  return call<number>(channel, 'getChatMemberCount', { chat_id: channel.channel });
}

/** Changes the fields given; the title and description only when they differ (Telegram rejects "not modified") */
export async function updateTelegramProfile(channel: TelegramChannel, update: { title?: string; description?: string; photo?: MediaFile }) {
  const current = await telegramProfile(channel);
  if (update.title !== undefined && update.title !== current.title) {
    await call(channel, 'setChatTitle', { chat_id: channel.channel, title: update.title });
  }
  if (update.description !== undefined && update.description !== current.description) {
    await call(channel, 'setChatDescription', { chat_id: channel.channel, description: update.description });
  }
  if (update.photo) await call(channel, 'setChatPhoto', { chat_id: channel.channel }, { field: 'photo', media: update.photo });
}

/** Publishes a post (text, or one photo or video with the text as its caption); returns its link */
export async function publishTelegram(channel: TelegramChannel, text: string, media: MediaFile | null): Promise<string | null> {
  const chat = { chat_id: channel.channel };
  let message: { message_id: number; chat: { username?: string } };
  if (!media) {
    message = await call(channel, 'sendMessage', { ...chat, text });
  } else if (isVideo(media.type)) {
    message = await call(channel, 'sendVideo', { ...chat, caption: text || undefined, supports_streaming: true }, { field: 'video', media });
  } else {
    message = await call(channel, 'sendPhoto', { ...chat, caption: text || undefined }, { field: 'photo', media });
  }
  // Public channels have a link to each post; private ones don't
  const username = message.chat.username;
  return username ? `https://t.me/${username}/${message.message_id}` : null;
}
