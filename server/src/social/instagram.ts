import type { Account } from './accounts.js';
import type { Adapter, CheckResult, LinkedAccount, OAuthProvider, PublishContext, PublishResult } from './adapter.js';
import { withTitle } from './adapter.js';
import { ReconnectError, SocialError, SocialSettings } from './common.js';
import { publicMediaUrl } from './media.js';
import { form, json, request } from './http.js';

/**
 * Instagram through the Instagram API with Unified login, the only setup Meta offers new apps: a
 * Facebook Login for Business configuration (its config_id) on the Meta app, where the admin logs in
 * with Instagram or Facebook and grants the Checkblade professional account (no Facebook Page
 * needed). The code becomes a business integration system user token, whose lifetime is set in the
 * configuration ("never" is best: such a token can't be refreshed, only granted again); the
 * Instagram account is the one assigned to it. Everything then goes to graph.facebook.com.
 *
 * Meta downloads the media itself from a public link, so photos and Reels go through the signed
 * public route of this server (ADMIN_PUBLIC_URL). Publishing is two steps: a container, which Meta
 * processes, then media_publish once it is FINISHED (the later check). Feed photos must be JPEG
 * (the panel converts them).
 */
const DIALOG = 'https://www.facebook.com/dialog/oauth';
const GRAPH = 'https://graph.facebook.com';
export const GRAPH_VERSION = 'v27.0';

interface GraphError {
  error?: { message?: string; code?: number; error_subcode?: number; error_user_msg?: string; fbtrace_id?: string } | string;
  error_message?: string;
}

function failure(data: GraphError | null, status: number): SocialError {
  const error = data?.error;
  if (typeof error === 'object' && error.code === 190) return new ReconnectError('instagram');
  if (typeof error === 'object' && (error.code === 10 || error.code === 200)) return new ReconnectError('instagram', 'нет прав на это действие');
  if (typeof error === 'object' && error.code === 9) return new SocialError('Instagram: превышен лимит публикаций за сутки', 502);
  const message = typeof error === 'object' ? error.error_user_msg ?? error.message : data?.error_message ?? error;
  // Meta's id of the request, which its support asks for
  const trace = typeof error === 'object' && error.fbtrace_id ? ` (fbtrace_id ${error.fbtrace_id})` : '';
  return new SocialError(`Instagram: ${message || `HTTP ${status}`}${trace}`, 502);
}

async function graph<T>(path: string, params: Record<string, string | undefined>, method: 'GET' | 'POST' = 'GET'): Promise<T> {
  const query = form(params);
  const url = `${GRAPH}/${GRAPH_VERSION}${path}`;
  const response = method === 'GET' ? await request('instagram', `${url}?${query}`) : await request('instagram', url, { method: 'POST', body: query });
  const data = await json<T & GraphError>(response);
  if (!response.ok || !data || data.error) throw failure(data, response.status);
  return data;
}

export interface InstagramProfile {
  id: string;
  username: string;
  name?: string;
  profile_picture_url?: string;
  followers_count?: number;
  media_count?: number;
}

export const instagramProfile = (token: string, igId: string) =>
  graph<InstagramProfile>(`/${igId}`, { fields: 'id,username,name,profile_picture_url,followers_count,media_count', access_token: token });

export const instagramOAuth: OAuthProvider = {
  // The system user token can't be refreshed: it is used until it expires, then granted again
  refreshAheadMs: 0,
  authorizeUrl(settings, { state, redirectUri }) {
    return `${DIALOG}?${form({
      client_id: settings.instagram.appId,
      config_id: settings.instagram.configId,
      redirect_uri: redirectUri,
      response_type: 'code',
      state,
    })}`;
  },
  async exchange(settings, { code, redirectUri }): Promise<LinkedAccount> {
    const response = await request(
      'instagram',
      `${GRAPH}/${GRAPH_VERSION}/oauth/access_token?${form({
        client_id: settings.instagram.appId,
        client_secret: settings.instagram.appSecret,
        redirect_uri: redirectUri,
        code,
      })}`
    );
    const tokens = await json<{ access_token?: string; expires_in?: number } & GraphError>(response);
    if (!response.ok || !tokens?.access_token) throw failure(tokens, response.status);
    const token = tokens.access_token;
    // The Instagram professional accounts the admin granted in the login dialog
    const { data: accounts = [] } = await graph<{ data?: { id: string; username?: string }[] }>('/me/assigned_instagram_accounts', {
      fields: 'id,username',
      access_token: token,
    });
    if (!accounts.length) throw new SocialError('Instagram: при входе не выбран ни один Instagram-аккаунт — подключите заново и отметьте Checkblade', 400);
    const profile = await instagramProfile(token, accounts[0].id);
    return {
      accountId: profile.id,
      name: profile.username,
      url: `https://www.instagram.com/${profile.username}/`,
      avatar: profile.profile_picture_url ?? null,
      tokens: { access: token },
      // No expiry when the configuration's token never expires
      expiresAt: tokens.expires_in ? Date.now() + tokens.expires_in * 1000 : null,
      extra: {},
    };
  },
  async refresh(_settings: SocialSettings, _account: Account): Promise<never> {
    throw new ReconnectError('instagram', 'срок доступа истёк');
  },
};

export const instagramAdapter: Adapter = {
  async publish({ settings, account, publication }: PublishContext): Promise<PublishResult> {
    const { kind, media, cover } = publication;
    if (!media) throw new SocialError(`Instagram: нужен ${kind === 'post' ? 'снимок' : 'видеофайл'}`, 400);
    if (kind === 'post' && media.type !== 'image/jpeg') throw new SocialError('Instagram: фото в ленту принимаются только в JPEG', 400);
    if (!settings.publicUrl) throw new SocialError('Instagram: задайте ADMIN_PUBLIC_URL, Instagram скачивает файлы по ссылке', 503);
    const url = publicMediaUrl(settings.publicUrl, settings.secret, media);
    const caption = withTitle(publication);
    const container = await graph<{ id: string }>(
      `/${account.accountId}/media`,
      kind === 'post'
        ? { image_url: url, caption, access_token: account.tokens.access }
        : {
            media_type: 'REELS',
            video_url: url,
            // The Reel's own cover picture (JPEG), else Instagram takes a frame
            cover_url: cover ? publicMediaUrl(settings.publicUrl, settings.secret, cover) : undefined,
            caption,
            share_to_feed: 'true',
            access_token: account.tokens.access,
          },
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
  // One request per post; a post deleted on Instagram is skipped
  const results = await Promise.all(
    ids.map((id) =>
      graph<{ id: string; like_count?: number; comments_count?: number }>(`/${id}`, { fields: 'like_count,comments_count', access_token: token }).catch(() => null)
    )
  );
  return results.filter((r) => r !== null).map((r) => ({ id: r.id, likes: r.like_count ?? 0, comments: r.comments_count ?? 0 }));
}
