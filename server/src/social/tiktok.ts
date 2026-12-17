import type { Account } from './accounts.js';
import type { Adapter, CheckResult, LinkedAccount, OAuthProvider, PublishContext, PublishResult } from './adapter.js';
import { withTitle } from './adapter.js';
import { batches, ReconnectError, SocialError, SocialSettings, UPLOAD_TIMEOUT_MS } from './common.js';
import { readRange } from './media.js';
import { form, json, request } from './http.js';

/**
 * TikTok through Login Kit and the Content Posting API (Direct Post). A video is uploaded from the
 * server in chunks (FILE_UPLOAD: no domain verification needed), then TikTok processes it: the
 * publication stays "processing" until the status check sees it done. Until TikTok audits the app,
 * posts can only be private (SELF_ONLY): the privacy options come from creator_info.
 */
const AUTH = 'https://www.tiktok.com/v2/auth/authorize/';
const API = 'https://open.tiktokapis.com/v2';
const SCOPES = ['user.info.basic', 'user.info.profile', 'user.info.stats', 'video.publish', 'video.list'];
const MAX_SINGLE = 64 * 1024 * 1024;
const CHUNK = 10 * 1024 * 1024;

interface TikTokError {
  error?: { code?: string; message?: string; log_id?: string } | string;
  error_description?: string;
  log_id?: string;
}

/** The request's name in messages: "creator_info/query", "user/info"… */
const label = (path: string) =>
  path
    .split('?')[0]
    .replace(/^\/(post\/publish\/)?/, '')
    .replace(/\/$/, '');

function failure(data: TikTokError | null, status: number, path?: string): SocialError {
  const error = data?.error;
  const code = typeof error === 'object' ? error.code : error;
  if (code === 'access_token_invalid' || code === 'invalid_grant' || status === 401) return new ReconnectError('tiktok');
  if (code === 'scope_not_authorized') return new ReconnectError('tiktok', 'не выданы нужные права');
  if (code === 'spam_risk_too_many_posts') return new SocialError('TikTok: дневной лимит публикаций исчерпан', 502);
  if (code === 'unaudited_client_can_only_post_to_private_accounts') {
    return new SocialError('TikTok: приложение не прошло аудит — публиковать можно только в приватный аккаунт', 502);
  }
  const message = typeof error === 'object' ? error.message : data?.error_description ?? code;
  // Which request, and TikTok's id of it (their support asks for it)
  const logId = (typeof error === 'object' ? error.log_id : undefined) ?? data?.log_id;
  const where = path ? ` (${label(path)}${code && code !== message ? `, ${code}` : ''}${logId ? `, log_id ${logId}` : ''})` : '';
  return new SocialError(`TikTok: ${message || `HTTP ${status}`}${where}`, 502);
}

/** GET without a body; POST with a JSON body, or with none (POST_EMPTY) where TikTok's docs send none */
const POST_EMPTY = Symbol('post without a body');

async function api<T>(token: string, path: string, body?: unknown): Promise<T> {
  const post = body !== undefined;
  const response = await request('tiktok', `${API}${path}`, {
    method: post ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}`, ...(post ? { 'Content-Type': 'application/json; charset=UTF-8' } : {}) },
    body: post && body !== POST_EMPTY ? JSON.stringify(body) : undefined,
  });
  const data = await json<{ data?: T } & TikTokError>(response);
  const code = typeof data?.error === 'object' ? data.error.code : undefined;
  if (!response.ok || !data || (code && code !== 'ok')) throw failure(data, response.status, path);
  return data.data as T;
}

interface TokenAnswer {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  refresh_expires_in: number;
  open_id: string;
}

async function tokenRequest(params: Record<string, string>): Promise<TokenAnswer> {
  const response = await request('tiktok', `${API}/oauth/token/`, {
    method: 'POST',
    // A string with the type set by hand: for URLSearchParams fetch sends
    // "application/x-www-form-urlencoded;charset=UTF-8", and TikTok rejects the charset as
    // "The request parameters are malformed"
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form(params).toString(),
  });
  const data = await json<Partial<TokenAnswer> & TikTokError>(response);
  if (!response.ok || !data?.access_token) throw failure(data, response.status, '/oauth/token/');
  return data as TokenAnswer;
}

export interface TikTokUser {
  open_id: string;
  display_name: string;
  username?: string;
  avatar_url?: string;
  follower_count?: number;
  likes_count?: number;
  video_count?: number;
}

export async function tiktokUser(token: string): Promise<TikTokUser> {
  const { user } = await api<{ user: TikTokUser }>(token, '/user/info/?fields=open_id,display_name,username,avatar_url,follower_count,likes_count,video_count');
  return user;
}

export const tiktokOAuth: OAuthProvider = {
  refreshAheadMs: 10 * 60_000,
  authorizeUrl(settings, { state, redirectUri }) {
    return `${AUTH}?${form({ client_key: settings.tiktok.clientKey, scope: SCOPES.join(','), response_type: 'code', redirect_uri: redirectUri, state })}`;
  },
  async exchange(settings, { code, redirectUri }): Promise<LinkedAccount> {
    const tokens = await tokenRequest({
      client_key: settings.tiktok.clientKey,
      client_secret: settings.tiktok.clientSecret,
      code,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
    });
    const user = await tiktokUser(tokens.access_token);
    return {
      accountId: tokens.open_id,
      name: user.display_name,
      url: user.username ? `https://www.tiktok.com/@${user.username}` : null,
      avatar: user.avatar_url ?? null,
      tokens: { access: tokens.access_token, refresh: tokens.refresh_token },
      expiresAt: Date.now() + tokens.expires_in * 1000,
      extra: { username: user.username ?? '', refreshExpiresAt: String(Date.now() + tokens.refresh_expires_in * 1000) },
    };
  },
  async refresh(settings: SocialSettings, account: Account) {
    if (!account.tokens.refresh) throw new ReconnectError('tiktok');
    const tokens = await tokenRequest({
      client_key: settings.tiktok.clientKey,
      client_secret: settings.tiktok.clientSecret,
      grant_type: 'refresh_token',
      refresh_token: account.tokens.refresh,
    });
    return { tokens: { access: tokens.access_token, refresh: tokens.refresh_token }, expiresAt: Date.now() + tokens.expires_in * 1000 };
  },
};

export interface CreatorInfo {
  nickname: string;
  username: string;
  privacyOptions: string[];
  commentDisabled: boolean;
  duetDisabled: boolean;
  stitchDisabled: boolean;
  maxDurationSec: number;
}

/** What the account may post now: the panel shows these choices, as TikTok's rules ask */
export async function creatorInfo(token: string): Promise<CreatorInfo> {
  const data = await api<{
    creator_nickname: string;
    creator_username: string;
    privacy_level_options: string[];
    comment_disabled: boolean;
    duet_disabled: boolean;
    stitch_disabled: boolean;
    max_video_post_duration_sec: number;
  }>(token, '/post/publish/creator_info/query/', POST_EMPTY);
  return {
    nickname: data.creator_nickname,
    username: data.creator_username,
    privacyOptions: data.privacy_level_options,
    commentDisabled: data.comment_disabled,
    duetDisabled: data.duet_disabled,
    stitchDisabled: data.stitch_disabled,
    maxDurationSec: data.max_video_post_duration_sec,
  };
}

/** TikTok's chunking: 5–64 MB chunks, the last one taking the remainder; a small file goes whole */
export function chunkPlan(size: number): { chunkSize: number; count: number } {
  if (size <= MAX_SINGLE) return { chunkSize: size, count: 1 };
  return { chunkSize: CHUNK, count: Math.floor(size / CHUNK) };
}

export const tiktokAdapter: Adapter = {
  async publish({ account, publication }: PublishContext): Promise<PublishResult> {
    const { media, options } = publication;
    if (!media) throw new SocialError('TikTok: нужен видеофайл', 400);
    const token = account.tokens.access;
    const info = await creatorInfo(token);
    const privacy = options.tiktokPrivacy;
    if (!privacy || !info.privacyOptions.includes(privacy)) {
      throw new SocialError(`TikTok: выберите, кто увидит видео (доступно: ${info.privacyOptions.join(', ')})`, 400);
    }
    if (media.duration && media.duration > info.maxDurationSec) {
      throw new SocialError(`TikTok: видео длиннее ${info.maxDurationSec} с, допустимых для этого аккаунта`, 400);
    }
    const { chunkSize, count } = chunkPlan(media.size);
    const init = await api<{ publish_id: string; upload_url: string }>(token, '/post/publish/video/init/', {
      post_info: {
        title: withTitle(publication),
        privacy_level: privacy,
        disable_comment: info.commentDisabled || options.tiktokComments === false,
        disable_duet: info.duetDisabled || options.tiktokDuet === false,
        disable_stitch: info.stitchDisabled || options.tiktokStitch === false,
        // Commercial content disclosure: TikTok labels the video accordingly
        brand_organic_toggle: options.tiktokBrandOrganic === true,
        brand_content_toggle: options.tiktokBrandContent === true,
      },
      source_info: { source: 'FILE_UPLOAD', video_size: media.size, chunk_size: chunkSize, total_chunk_count: count },
    });
    for (let i = 0; i < count; i++) {
      const start = i * chunkSize;
      // The last chunk takes the remainder (up to 128 MB)
      const end = i === count - 1 ? media.size : start + chunkSize;
      const response = await request('tiktok', init.upload_url, {
        method: 'PUT',
        headers: { 'Content-Type': media.type, 'Content-Range': `bytes ${start}-${end - 1}/${media.size}` },
        body: new Uint8Array(await readRange(media, start, end)),
        timeout: UPLOAD_TIMEOUT_MS,
      });
      if (!response.ok) throw new SocialError(`TikTok: часть видео не принята (HTTP ${response.status})`, 502);
    }
    const warning = privacy === 'SELF_ONLY' ? 'видно только вам (приватная публикация)' : undefined;
    return { status: 'processing', ref: init.publish_id, warning };
  },

  async check({ account }: PublishContext, publishId: string): Promise<CheckResult> {
    const data = await api<{ status: string; fail_reason?: string; publicaly_available_post_id?: (string | number)[] }>(
      account.tokens.access,
      '/post/publish/status/fetch/',
      { publish_id: publishId }
    );
    if (data.status === 'FAILED') return { status: 'failed', error: `TikTok: публикация не удалась (${data.fail_reason ?? 'причина не указана'})` };
    if (data.status !== 'PUBLISH_COMPLETE') return { status: 'processing' };
    const id = data.publicaly_available_post_id?.[0];
    const username = account.extra.username;
    // A private post has no public id
    return { status: 'published', url: id && username ? `https://www.tiktok.com/@${username}/video/${id}` : null, externalId: id ? String(id) : undefined };
  },
};

export interface TikTokVideoStats {
  id: string;
  views: number;
  likes: number;
  comments: number;
  shares: number;
}

export async function tiktokVideoStats(token: string, ids: string[]): Promise<TikTokVideoStats[]> {
  // 20 ids per request
  const pages = await Promise.all(
    batches(ids, 20).map((page) =>
      api<{ videos?: { id: string; view_count?: number; like_count?: number; comment_count?: number; share_count?: number }[] }>(
        token,
        '/video/query/?fields=id,view_count,like_count,comment_count,share_count',
        { filters: { video_ids: page } }
      )
    )
  );
  return pages.flatMap(({ videos = [] }) => videos).map((v) => ({ id: v.id, views: v.view_count ?? 0, likes: v.like_count ?? 0, comments: v.comment_count ?? 0, shares: v.share_count ?? 0 }));
}
