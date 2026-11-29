import { isVideo, MediaFile, SocialError, TIMEOUT_MS, UPLOAD_TIMEOUT_MS } from './common.js';

/**
 * VK community through the VK API, with an access token of a community administrator (a user
 * token: a community's own token can't upload photos to the wall or read stats.get). Posts go to
 * the wall from the community; photos and videos are uploaded first, then attached. The token stays
 * on the server.
 */
const API = 'https://api.vk.com/method';
const VERSION = '5.199';

export interface VkCommunity {
  token: string;
  /** The community's id, without the minus */
  groupId: string;
}

type Params = Record<string, string | number | undefined>;

async function call<T>({ token }: VkCommunity, method: string, params: Params = {}): Promise<T> {
  const body = new URLSearchParams({ access_token: token, v: VERSION });
  for (const [key, value] of Object.entries(params)) if (value !== undefined) body.set(key, String(value));
  let response: Response;
  try {
    response = await fetch(`${API}/${method}`, { method: 'POST', body, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new SocialError('ВКонтакте: сервер не отвечает', 502);
  }
  const data = (await response.json().catch(() => null)) as { response?: T; error?: { error_code: number; error_msg: string } } | null;
  if (!data || data.error || data.response === undefined) {
    const code = data?.error?.error_code;
    const reason =
      code === 5
        ? 'токен недействителен'
        : code === 15 || code === 27 || code === 7
          ? 'у токена нет прав на это действие (нужен токен администратора сообщества)'
          : data?.error?.error_msg ?? `HTTP ${response.status}`;
    throw new SocialError(`ВКонтакте: ${reason}`, 502);
  }
  return data.response;
}

/** Uploads a file to the URL VK gave for it; returns VK's answer for the save call */
async function upload<T>(url: string, field: string, media: MediaFile): Promise<T> {
  const form = new FormData();
  form.append(field, new Blob([new Uint8Array(media.bytes)], { type: media.type }), media.name);
  let response: Response;
  try {
    response = await fetch(url, { method: 'POST', body: form, signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS) });
  } catch {
    throw new SocialError('ВКонтакте: не удалось загрузить файл', 502);
  }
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
  name: string;
  description?: string;
  site?: string;
  screen_name: string;
  members_count?: number;
}

export async function vkProfile(community: VkCommunity): Promise<VkProfile> {
  const result = await call<{ groups: VkGroup[] } | VkGroup[]>(community, 'groups.getById', {
    group_id: community.groupId,
    fields: 'description,site,members_count',
  });
  // 5.199 answers { groups: [...] }; older versions a plain array
  const group = Array.isArray(result) ? result[0] : result.groups[0];
  if (!group) throw new SocialError('ВКонтакте: сообщество не найдено (VK_GROUP_ID)', 502);
  return {
    title: group.name,
    description: group.description ?? '',
    website: group.site ?? '',
    screenName: group.screen_name,
    members: group.members_count ?? 0,
  };
}

export async function updateVkProfile(community: VkCommunity, update: { title?: string; description?: string; website?: string; photo?: MediaFile }) {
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
async function attachment(community: VkCommunity, media: MediaFile, text: string): Promise<string> {
  if (isVideo(media.type)) {
    const target = await call<{ upload_url: string; video_id: number; owner_id: number }>(community, 'video.save', {
      group_id: community.groupId,
      name: text.split('\n')[0].slice(0, 120) || media.name,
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

/** Publishes a post on the community's wall; returns its link */
export async function publishVk(community: VkCommunity, text: string, media: MediaFile | null): Promise<string> {
  const attachments = media ? await attachment(community, media, text) : undefined;
  const { post_id } = await call<{ post_id: number }>(community, 'wall.post', {
    owner_id: `-${community.groupId}`,
    from_group: 1,
    message: text,
    attachments,
  });
  return `https://vk.com/wall-${community.groupId}_${post_id}`;
}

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
