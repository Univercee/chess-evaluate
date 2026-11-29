import type { Account } from './accounts.js';
import type { Adapter, CheckResult, LinkedAccount, OAuthProvider, PublishContext, PublishResult } from './adapter.js';
import { withTitle } from './adapter.js';
import { ReconnectError, SocialError, SocialSettings } from './common.js';
import { publicMediaUrl } from './media.js';
import { form, json, request } from './http.js';

/**
 * Instagram through the Instagram API with Instagram Login (a professional account, no Facebook
 * page). Meta downloads the media itself from a public link, so photos and Reels go through the
 * signed public route of this server (ADMIN_PUBLIC_URL). Publishing is two steps: a container,
 * which Meta processes, then media_publish once it is FINISHED (the later check).
 * Feed photos must be JPEG (the panel converts them).
 */
const AUTH = 'https://www.instagram.com/oauth/authorize';
const SHORT_TOKEN = 'https://api.instagram.com/oauth/access_token';
const GRAPH = 'https://graph.instagram.com';
const VERSION = 'v23.0';
const SCOPES = ['instagram_business_basic', 'instagram_business_content_publish'];
/** Long-lived tokens live 60 days and are refreshed well before */
const REFRESH_AHEAD_MS = 20 * 24 * 60 * 60 * 1000;

interface GraphError {
  error?: { message?: string; code?: number; error_user_msg?: string } | string;
  error_message?: string;
}

function failure(data: GraphError | null, status: number): SocialError {
  const error = data?.error;
  if (typeof error === 'object' && error.code === 190) return new ReconnectError('instagram');
  if (typeof error === 'object' && (error.code === 10 || error.code === 200)) return new ReconnectError('instagram', 'нет прав на публикацию');
  if (typeof error === 'object' && error.code === 9) return new SocialError('Instagram: превышен лимит публикаций за сутки', 502);
  const message = typeof error === 'object' ? error.error_user_msg ?? error.message : data?.error_message ?? error;
  return new SocialError(`Instagram: ${message || `HTTP ${status}`}`, 502);
}

async function graph<T>(path: string, params: Record<string, string | undefined>, method: 'GET' | 'POST' = 'GET'): Promise<T> {
  const query = form(params);
  const url = `${GRAPH}/${VERSION}${path}`;
  const response = method === 'GET' ? await request('instagram', `${url}?${query}`) : await request('instagram', url, { method: 'POST', body: query });
  const data = await json<T & GraphError>(response);
  if (!response.ok || !data || data.error) throw failure(data, response.status);
  return data;
}

interface Profile {
  user_id: string;
  username: string;
  name?: string;
  profile_picture_url?: string;
  followers_count?: number;
  media_count?: number;
}

export const instagramProfile = (token: string) =>
  graph<Profile>('/me', { fields: 'user_id,username,name,profile_picture_url,followers_count,media_count', access_token: token });

export const instagramOAuth: OAuthProvider = {
  refreshAheadMs: REFRESH_AHEAD_MS,
  authorizeUrl(settings, { state, redirectUri }) {
    return `${AUTH}?${form({ client_id: settings.instagram.appId, redirect_uri: redirectUri, response_type: 'code', scope: SCOPES.join(','), state })}`;
  },
  async exchange(settings, { code, redirectUri }): Promise<LinkedAccount> {
    const short = await request('instagram', SHORT_TOKEN, {
      method: 'POST',
      body: form({
        client_id: settings.instagram.appId,
        client_secret: settings.instagram.appSecret,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
        // Instagram appends "#_" to the code in the redirect
        code: code.replace(/#_$/, ''),
      }),
    });
    const shortData = await json<{ access_token?: string; data?: { access_token: string }[] } & GraphError>(short);
    const shortToken = shortData?.access_token ?? shortData?.data?.[0]?.access_token;
    if (!short.ok || !shortToken) throw failure(shortData, short.status);
    // A short-lived token lasts an hour: exchange it for a 60-day one right away
    const long = await request('instagram', `${GRAPH}/access_token?${form({ grant_type: 'ig_exchange_token', client_secret: settings.instagram.appSecret, access_token: shortToken })}`);
    const longData = await json<{ access_token?: string; expires_in?: number } & GraphError>(long);
    if (!long.ok || !longData?.access_token) throw failure(longData, long.status);
    const profile = await instagramProfile(longData.access_token);
    return {
      accountId: profile.user_id,
      name: profile.username,
      url: `https://www.instagram.com/${profile.username}/`,
      avatar: profile.profile_picture_url ?? null,
      tokens: { access: longData.access_token },
      expiresAt: Date.now() + (longData.expires_in ?? 60 * 24 * 3600) * 1000,
      extra: {},
    };
  },
  async refresh(_settings: SocialSettings, account: Account) {
    const response = await request('instagram', `${GRAPH}/refresh_access_token?${form({ grant_type: 'ig_refresh_token', access_token: account.tokens.access })}`);
    const data = await json<{ access_token?: string; expires_in?: number } & GraphError>(response);
    if (!response.ok || !data?.access_token) throw failure(data, response.status);
    return { tokens: { access: data.access_token }, expiresAt: Date.now() + (data.expires_in ?? 60 * 24 * 3600) * 1000 };
  },
};

export const instagramAdapter: Adapter = {
  async publish({ settings, account, publication }: PublishContext): Promise<PublishResult> {
    const { kind, media } = publication;
    if (!media) throw new SocialError(`Instagram: нужен ${kind === 'post' ? 'снимок' : 'видеофайл'}`, 400);
    if (kind === 'post' && media.type !== 'image/jpeg') throw new SocialError('Instagram: фото в ленту принимаются только в JPEG', 400);
    if (!settings.publicUrl) throw new SocialError('Instagram: задайте ADMIN_PUBLIC_URL, Instagram скачивает файлы по ссылке', 503);
    const url = publicMediaUrl(settings.publicUrl, settings.secret, media);
    const caption = withTitle(publication);
    const container = await graph<{ id: string }>(
      `/${account.accountId}/media`,
      kind === 'post'
        ? { image_url: url, caption, access_token: account.tokens.access }
        : { media_type: 'REELS', video_url: url, caption, share_to_feed: 'true', access_token: account.tokens.access },
      'POST'
    );
    return { status: 'processing', ref: container.id };
  },

  async check({ account }: PublishContext, containerId: string): Promise<CheckResult> {
    const token = account.tokens.access;
    const container = await graph<{ status_code?: string; status?: string }>(`/${containerId}`, { fields: 'status_code,status', access_token: token });
    if (container.status_code === 'ERROR' || container.status_code === 'EXPIRED') {
      return { status: 'failed', error: `Instagram: файл не обработан (${container.status ?? container.status_code})` };
    }
    if (container.status_code !== 'FINISHED') return { status: 'processing' };
    const published = await graph<{ id: string }>(`/${account.accountId}/media_publish`, { creation_id: containerId, access_token: token }, 'POST');
    const media = await graph<{ permalink?: string }>(`/${published.id}`, { fields: 'permalink', access_token: token }).catch(() => ({ permalink: undefined }));
    return { status: 'published', url: media.permalink ?? null, externalId: published.id };
  },
};

export interface InstagramMediaStats {
  id: string;
  likes: number;
  comments: number;
}

export async function instagramMediaStats(token: string, ids: string[]): Promise<InstagramMediaStats[]> {
  const results = await Promise.all(
    ids.slice(0, 25).map((id) =>
      graph<{ id: string; like_count?: number; comments_count?: number }>(`/${id}`, { fields: 'like_count,comments_count', access_token: token }).catch(() => null)
    )
  );
  return results.filter((r) => r !== null).map((r) => ({ id: r.id, likes: r.like_count ?? 0, comments: r.comments_count ?? 0 }));
}
