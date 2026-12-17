import type { Account } from './accounts.js';
import type { Adapter, LinkedAccount, OAuthProvider, PublishContext, PublishResult } from './adapter.js';
import { batches, ReconnectError, SocialError, SocialSettings, StoredFile, TITLE_MAX, UPLOAD_TIMEOUT_MS } from './common.js';
import { fileBlob, readRange } from './media.js';
import { form, json, request } from './http.js';

/**
 * YouTube through the YouTube Data API v3, with Google OAuth (an offline refresh token). Videos and
 * Shorts are the same upload: a Short is a vertical video up to 3 minutes, with #Shorts in its
 * title. The upload is resumable, in chunks read from disk.
 */
const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const API = 'https://www.googleapis.com/youtube/v3';
const UPLOAD = 'https://www.googleapis.com/upload/youtube/v3';
const SCOPES = ['https://www.googleapis.com/auth/youtube.upload', 'https://www.googleapis.com/auth/youtube.readonly'];
/** A multiple of 256 KiB, as the resumable protocol asks */
export const CHUNK_BYTES = 8 * 1024 * 1024;
/** Education */
const CATEGORY = '27';

interface GoogleError {
  error?: string | { code?: number; message?: string; errors?: { reason?: string }[] };
  error_description?: string;
}

function failure(data: GoogleError | null, status: number): SocialError {
  const error = data?.error;
  if (error === 'invalid_grant' || status === 401) return new ReconnectError('youtube');
  const reason = typeof error === 'object' ? error.errors?.[0]?.reason : undefined;
  if (reason === 'quotaExceeded' || reason === 'uploadLimitExceeded') return new SocialError('YouTube: исчерпана дневная квота загрузок, попробуйте завтра', 502);
  if (reason === 'youtubeSignupRequired') return new SocialError('YouTube: у аккаунта нет канала', 502);
  const text = typeof error === 'object' ? error.message : data?.error_description ?? error;
  return new SocialError(`YouTube: ${text ?? `HTTP ${status}`}`, 502);
}

async function api<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  const response = await request('youtube', `${API}${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, ...init.headers } });
  const data = await json<T & GoogleError>(response);
  if (!response.ok || !data) throw failure(data, response.status);
  return data;
}

async function tokenRequest(params: Record<string, string>) {
  const response = await request('youtube', TOKEN, { method: 'POST', body: form(params) });
  const data = await json<{ access_token?: string; refresh_token?: string; expires_in?: number } & GoogleError>(response);
  if (!response.ok || !data?.access_token) throw failure(data, response.status);
  return data as { access_token: string; refresh_token?: string; expires_in?: number };
}

interface Channel {
  id: string;
  snippet: { title: string; customUrl?: string; thumbnails?: { default?: { url: string } } };
  statistics?: { subscriberCount?: string; viewCount?: string; videoCount?: string };
}

export async function youtubeChannel(token: string): Promise<Channel> {
  const { items } = await api<{ items?: Channel[] }>(token, '/channels?part=snippet,statistics&mine=true');
  if (!items?.length) throw new SocialError('YouTube: у этого аккаунта нет канала', 502);
  return items[0];
}

export const youtubeOAuth: OAuthProvider = {
  refreshAheadMs: 5 * 60_000,
  authorizeUrl(settings, { state, redirectUri, challenge }) {
    const query = form({
      client_id: settings.google.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: SCOPES.join(' '),
      // A refresh token every time, so a relink replaces a revoked one
      access_type: 'offline',
      prompt: 'consent',
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
    });
    return `${AUTH}?${query}`;
  },
  async exchange(settings, { code, redirectUri, verifier }): Promise<LinkedAccount> {
    const tokens = await tokenRequest({
      code,
      client_id: settings.google.clientId,
      client_secret: settings.google.clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
      code_verifier: verifier,
    });
    if (!tokens.refresh_token) throw new SocialError('YouTube: Google не выдал refresh token, отзовите доступ в настройках аккаунта Google и подключите снова', 502);
    const channel = await youtubeChannel(tokens.access_token);
    return {
      accountId: channel.id,
      name: channel.snippet.title,
      url: channel.snippet.customUrl ? `https://www.youtube.com/${channel.snippet.customUrl}` : `https://www.youtube.com/channel/${channel.id}`,
      avatar: channel.snippet.thumbnails?.default?.url ?? null,
      tokens: { access: tokens.access_token, refresh: tokens.refresh_token },
      expiresAt: Date.now() + (tokens.expires_in ?? 3600) * 1000,
      extra: {},
    };
  },
  async refresh(settings: SocialSettings, account: Account) {
    if (!account.tokens.refresh) throw new ReconnectError('youtube');
    const tokens = await tokenRequest({
      refresh_token: account.tokens.refresh,
      client_id: settings.google.clientId,
      client_secret: settings.google.clientSecret,
      grant_type: 'refresh_token',
    });
    return { tokens: { access: tokens.access_token, refresh: tokens.refresh_token ?? account.tokens.refresh }, expiresAt: Date.now() + (tokens.expires_in ?? 3600) * 1000 };
  },
};

/** The title YouTube gets: a Short carries #Shorts, within the 100-character limit */
export function youtubeTitle(kind: string, title: string): string {
  const base = title.trim().slice(0, TITLE_MAX);
  if (kind !== 'short' || /#shorts/i.test(base)) return base;
  const tag = ' #Shorts';
  return `${base.slice(0, TITLE_MAX - tag.length)}${tag}`;
}

/** Sends the file to a resumable upload session, chunk by chunk; returns the created video */
async function uploadChunks(token: string, session: string, file: StoredFile): Promise<{ id: string }> {
  let start = 0;
  for (;;) {
    const end = Math.min(start + CHUNK_BYTES, file.size);
    const chunk = await readRange(file, start, end);
    const response = await request('youtube', session, {
      method: 'PUT',
      // A 308 here means "send the next chunk", not a redirect
      redirect: 'manual',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': file.type, 'Content-Range': `bytes ${start}-${end - 1}/${file.size}` },
      body: new Uint8Array(chunk),
      timeout: UPLOAD_TIMEOUT_MS,
    });
    if (response.status === 308) {
      // Range: bytes=0-N is what YouTube has; continue after it
      const range = response.headers.get('range');
      start = range ? Number(range.split('-')[1]) + 1 : end;
      continue;
    }
    const data = await json<{ id?: string } & GoogleError>(response);
    if (!response.ok || !data?.id) throw failure(data, response.status);
    return { id: data.id };
  }
}

export const youtubeAdapter: Adapter = {
  async publish({ account, publication }: PublishContext): Promise<PublishResult> {
    const { kind, media, cover, options } = publication;
    if (!media) throw new SocialError('YouTube: нужен видеофайл', 400);
    const token = account.tokens.access;
    const start = await request('youtube', `${UPLOAD}/videos?uploadType=resumable&part=snippet,status`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(media.size),
        'X-Upload-Content-Type': media.type,
      },
      body: JSON.stringify({
        snippet: { title: youtubeTitle(kind, publication.title), description: publication.text, categoryId: CATEGORY },
        status: { privacyStatus: options.youtubePrivacy ?? 'public', selfDeclaredMadeForKids: false },
      }),
    });
    const session = start.headers.get('location');
    if (!start.ok || !session) throw failure(await json<GoogleError>(start), start.status);
    const video = await uploadChunks(token, session, media);

    // A custom thumbnail needs a verified channel: its failure doesn't undo the upload
    let warning: string | undefined;
    if (cover && kind === 'video') {
      const response = await request('youtube', `${UPLOAD}/thumbnails/set?videoId=${video.id}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': cover.type },
        body: await fileBlob(cover),
      });
      if (!response.ok) {
        const error = failure(await json<GoogleError>(response), response.status);
        warning = `обложка не установлена (${error.message.replace(/^YouTube: /, '')}); для своих обложек канал должен быть подтверждён`;
      }
    }
    const url = kind === 'short' ? `https://www.youtube.com/shorts/${video.id}` : `https://www.youtube.com/watch?v=${video.id}`;
    return { status: 'published', url, externalId: video.id, warning };
  },
};

export interface YoutubeVideoStats {
  id: string;
  views: number;
  likes: number;
  comments: number;
}

export async function youtubeVideoStats(token: string, ids: string[]): Promise<YoutubeVideoStats[]> {
  // 50 ids per request
  const pages = await Promise.all(
    batches(ids, 50).map((page) =>
      api<{ items?: { id: string; statistics?: { viewCount?: string; likeCount?: string; commentCount?: string } }[] }>(token, `/videos?part=statistics&id=${page.join(',')}`)
    )
  );
  return pages.flatMap(({ items = [] }) => items).map((item) => ({
    id: item.id,
    views: Number(item.statistics?.viewCount ?? 0),
    likes: Number(item.statistics?.likeCount ?? 0),
    comments: Number(item.statistics?.commentCount ?? 0),
  }));
}
