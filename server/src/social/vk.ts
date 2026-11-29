import type { Account } from './accounts.js';
import type { Adapter, LinkedAccount, PublishContext, PublishResult } from './adapter.js';
import { withTitle } from './adapter.js';
import { isVideo, ReconnectError, SocialError, StoredFile, TIMEOUT_MS, UPLOAD_TIMEOUT_MS } from './common.js';
import { fileBlob } from './media.js';
import { formData, request } from './http.js';

/**
 * VK community through the VK API, with an access token of a community administrator (a user
 * token with wall, photos, video, groups, stats and offline: a community's own token can't upload
 * photos to the wall or read stats.get), typed into the panel with the community's id. Posts go to
 * the wall from the community; photos and videos are uploaded first, then attached. VK's clips
 * have no documented upload for apps, so a short video is posted as a regular video.
 */
const API = 'https://api.vk.com/method';
const VERSION = '5.199';

export interface VkCommunity {
  token: string;
  /** The community's id, without the minus */
  groupId: string;
}

export const vkCommunity = (account: Account): VkCommunity => ({ token: account.tokens.access, groupId: account.extra.groupId ?? account.accountId });

type Params = Record<string, string | number | undefined>;

async function call<T>({ token }: VkCommunity, method: string, params: Params = {}): Promise<T> {
  const body = new URLSearchParams({ access_token: token, v: VERSION });
  for (const [key, value] of Object.entries(params)) if (value !== undefined) body.set(key, String(value));
  const response = await request('vk', `${API}/${method}`, { method: 'POST', body, timeout: TIMEOUT_MS });
  const data = (await response.json().catch(() => null)) as { response?: T; error?: { error_code: number; error_msg: string } } | null;
  if (!data || data.error || data.response === undefined) {
    const code = data?.error?.error_code;
    if (code === 5) throw new ReconnectError('vk', 'токен недействителен');
    const reason =
      code === 15 || code === 27 || code === 7
        ? 'у токена нет прав на это действие (нужен токен администратора сообщества)'
        : data?.error?.error_msg ?? `HTTP ${response.status}`;
    throw new SocialError(`ВКонтакте: ${reason}`, 502);
  }
  return data.response;
}

/** Uploads a file to the URL VK gave for it; returns VK's answer for the save call */
async function upload<T>(url: string, field: string, file: StoredFile): Promise<T> {
  const form = formData('vk');
  form.append(field, await fileBlob(file), file.name);
  const response = await request('vk', url, { method: 'POST', body: form, timeout: UPLOAD_TIMEOUT_MS });
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !data || data.error) throw new SocialError(`ВКонтакте: файл не принят (${data?.error ?? `HTTP ${response.status}`})`, 502);
  return data;
}

export interface VkProfile {
  title: string;
  description: string;
  website: string;
  screenName: string;
  members: number;
}

interface VkGroup {
  id: number;
  name: string;
  description?: string;
  site?: string;
  screen_name: string;
  members_count?: number;
  photo_100?: string;
}

async function vkGroup(community: VkCommunity): Promise<VkGroup> {
  const result = await call<{ groups: VkGroup[] } | VkGroup[]>(community, 'groups.getById', {
    group_id: community.groupId,
    fields: 'description,site,members_count',
  });
  // 5.199 answers { groups: [...] }; older versions a plain array
  const group = Array.isArray(result) ? result[0] : result.groups[0];
  if (!group) throw new SocialError('ВКонтакте: сообщество не найдено', 502);
  return group;
}

/** Checks the token on the community: the account to save */
export async function linkVk(token: string, groupId: string): Promise<LinkedAccount> {
  const community = { token, groupId };
  const group = await vkGroup(community);
  // Only an administrator can post from the community and read its statistics
  const admin = await call<{ items: number[] }>(community, 'groups.get', { filter: 'admin', count: 1000 });
  if (!admin.items.includes(group.id)) throw new SocialError('ВКонтакте: владелец токена не администратор этого сообщества', 400);
  return {
    accountId: String(group.id),
    name: group.name,
    url: `https://vk.com/${group.screen_name}`,
    avatar: group.photo_100 ?? null,
    tokens: { access: token },
    expiresAt: null,
    extra: { groupId: String(group.id) },
  };
}

export async function vkProfile(community: VkCommunity): Promise<VkProfile> {
  const group = await vkGroup(community);
  return {
    title: group.name,
    description: group.description ?? '',
    website: group.site ?? '',
    screenName: group.screen_name,
    members: group.members_count ?? 0,
  };
}

export async function updateVkProfile(community: VkCommunity, update: { title?: string; description?: string; website?: string; photo?: StoredFile }) {
  if (update.title !== undefined || update.description !== undefined || update.website !== undefined) {
    await call(community, 'groups.edit', {
      group_id: community.groupId,
      title: update.title,
      description: update.description,
      website: update.website,
    });
  }
  if (update.photo) {
    const { upload_url } = await call<{ upload_url: string }>(community, 'photos.getOwnerPhotoUploadServer', { owner_id: `-${community.groupId}` });
    const saved = await upload<{ server: number; hash: string; photo: string }>(upload_url, 'photo', update.photo);
    await call(community, 'photos.saveOwnerPhoto', { server: saved.server, hash: saved.hash, photo: saved.photo });
  }
}

/** The media as a wall attachment: a photo, or a video in the community's videos */
async function attachment(community: VkCommunity, media: StoredFile, title: string, text: string): Promise<string> {
  if (isVideo(media.type)) {
    const target = await call<{ upload_url: string; video_id: number; owner_id: number }>(community, 'video.save', {
      group_id: community.groupId,
      name: (title || text.split('\n')[0]).slice(0, 120) || media.name,
      description: text.slice(0, 5000),
      wallpost: 0,
    });
    await upload(target.upload_url, 'video_file', media);
    return `video${target.owner_id}_${target.video_id}`;
  }
  const { upload_url } = await call<{ upload_url: string }>(community, 'photos.getWallUploadServer', { group_id: community.groupId });
  const uploaded = await upload<{ server: number; photo: string; hash: string }>(upload_url, 'photo', media);
  const [photo] = await call<{ id: number; owner_id: number }[]>(community, 'photos.saveWallPhoto', {
    group_id: community.groupId,
    server: uploaded.server,
    photo: uploaded.photo,
    hash: uploaded.hash,
  });
  return `photo${photo.owner_id}_${photo.id}`;
}

export const vkAdapter: Adapter = {
  /** A post on the community's wall: the text with a photo or a video attached */
  async publish({ account, publication }: PublishContext): Promise<PublishResult> {
    const community = vkCommunity(account);
    const { kind, title, text, media } = publication;
    const attachments = media ? await attachment(community, media, title, text) : undefined;
    const { post_id } = await call<{ post_id: number }>(community, 'wall.post', {
      owner_id: `-${community.groupId}`,
      from_group: 1,
      message: withTitle(publication),
      attachments,
    });
    return {
      status: 'published',
      url: `https://vk.com/wall-${community.groupId}_${post_id}`,
      externalId: String(post_id),
      warning: kind === 'short' ? 'опубликовано как обычное видео: загрузку клипов API ВКонтакте не поддерживает' : undefined,
    };
  },
};

export interface VkStats {
  members: number;
  byDay: { date: string; visitors: number; views: number; reach: number; subscribed: number; unsubscribed: number }[];
  posts: { url: string; date: number; text: string; views: number; likes: number; reposts: number; comments: number }[];
}

interface VkPeriod {
  period_from: number;
  visitors?: { views?: number; visitors?: number };
  reach?: { reach?: number };
  activity?: { subscribed?: number; unsubscribed?: number };
}

interface VkWallPost {
  id: number;
  date: number;
  text: string;
  views?: { count: number };
  likes?: { count: number };
  reposts?: { count: number };
  comments?: { count: number };
}

/** The community's statistics for the last `days` days and its latest posts */
export async function vkStats(community: VkCommunity, days: number): Promise<VkStats> {
  const from = Math.floor(Date.now() / 1000) - days * 24 * 60 * 60;
  const [profile, periods, wall] = await Promise.all([
    vkProfile(community),
    call<VkPeriod[]>(community, 'stats.get', { group_id: community.groupId, timestamp_from: from, interval: 'day', intervals_count: days }),
    call<{ items: VkWallPost[] }>(community, 'wall.get', { owner_id: `-${community.groupId}`, count: 20 }),
  ]);
  return {
    members: profile.members,
    byDay: periods
      .map((p) => ({
        date: new Date(p.period_from * 1000).toISOString().slice(0, 10),
        visitors: p.visitors?.visitors ?? 0,
        views: p.visitors?.views ?? 0,
        reach: p.reach?.reach ?? 0,
        subscribed: p.activity?.subscribed ?? 0,
        unsubscribed: p.activity?.unsubscribed ?? 0,
      }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    posts: wall.items.map((post) => ({
      url: `https://vk.com/wall-${community.groupId}_${post.id}`,
      date: post.date,
      text: post.text,
      views: post.views?.count ?? 0,
      likes: post.likes?.count ?? 0,
      reposts: post.reposts?.count ?? 0,
      comments: post.comments?.count ?? 0,
    })),
  };
}
