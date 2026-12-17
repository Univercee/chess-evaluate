import type { Db } from '../db.js';
import { getAccount } from './accounts.js';
import { Network, NETWORKS, SocialSettings } from './common.js';
import { instagramMediaStats, instagramProfile } from './instagram.js';
import { freshAccount } from './oauth.js';
import { publishedIds } from './posts.js';
import { telegramChannel, telegramMembers } from './telegram.js';
import { tiktokUser, tiktokVideoStats } from './tiktok.js';
import { vkCommunity, vkPostStats, vkProfile, vkStats, VkStats } from './vk.js';
import { youtubeChannel, youtubeVideoStats } from './youtube.js';

/**
 * Statistics of the linked networks. Every network's follower count, views and likes are recorded
 * daily (housekeeping, and the Social tab's cards on a day without one), which draws their history:
 * Telegram's Bot API gives nothing but followers. VK has its own statistics
 * (stats.get); YouTube, TikTok and Instagram give account totals and the numbers of each post we
 * published there. Upstream answers are cached for CACHE_MS, like Metrica's.
 */
const CACHE_MS = 10 * 60 * 1000;

const today = () => new Date().toISOString().slice(0, 10);

/** Merged into the day's snapshot: a follower count taken alone keeps the day's views and likes */
function putSnapshot(db: Db, network: string, value: Partial<Snapshot>, day = today()) {
  const row = db.prepare('SELECT json FROM social_snapshots WHERE network = ? AND day = ?').get(network, day) as { json: string } | undefined;
  const merged = { ...(row ? (JSON.parse(row.json) as object) : {}), ...value };
  db.prepare(
    'INSERT INTO social_snapshots (network, day, json) VALUES (?, ?, ?) ON CONFLICT(network, day) DO UPDATE SET json = excluded.json'
  ).run(network, day, JSON.stringify(merged));
}

/** A day of a network: views and likes are null where it gives none (and on days before they were recorded) */
export interface Snapshot {
  followers: number;
  views: number | null;
  likes: number | null;
}

function history(db: Db, network: string, days: number): ({ date: string } & Snapshot)[] {
  const from = new Date(Date.now() - (days - 1) * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const rows = db.prepare('SELECT day, json FROM social_snapshots WHERE network = ? AND day >= ? ORDER BY day').all(network, from) as { day: string; json: string }[];
  return rows.map((row) => {
    const value = JSON.parse(row.json) as { followers?: number; members?: number; views?: number | null; likes?: number | null };
    return { date: row.day, followers: value.followers ?? value.members ?? 0, views: value.views ?? null, likes: value.likes ?? null };
  });
}

function snapshots(db: Db, network: string, days: number): { date: string; followers: number }[] {
  const from = new Date(Date.now() - (days - 1) * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const rows = db.prepare('SELECT day, json FROM social_snapshots WHERE network = ? AND day >= ? ORDER BY day').all(network, from) as {
    day: string;
    json: string;
  }[];
  return rows.map((row) => {
    const value = JSON.parse(row.json) as { followers?: number; members?: number };
    return { date: row.day, followers: value.followers ?? value.members ?? 0 };
  });
}

export function cached<T>(db: Db, key: string, refresh: boolean): T | null {
  if (refresh) return null;
  const row = db.prepare('SELECT json, fetched_at FROM stats_cache WHERE query = ?').get(key) as { json: string; fetched_at: number } | undefined;
  return row && Date.now() - row.fetched_at < CACHE_MS ? (JSON.parse(row.json) as T) : null;
}

export function cache(db: Db, key: string, value: { fetchedAt: number }) {
  db.prepare(
    'INSERT INTO stats_cache (query, json, fetched_at) VALUES (?, ?, ?) ON CONFLICT(query) DO UPDATE SET json = excluded.json, fetched_at = excluded.fetched_at'
  ).run(key, JSON.stringify(value), value.fetchedAt);
}

/** The follower count of a linked network now */
async function followers(db: Db, settings: SocialSettings, network: Network): Promise<number> {
  const account = await freshAccount(db, settings, network);
  switch (network) {
    case 'telegram':
      return telegramMembers(telegramChannel(account));
    case 'vk':
      return (await vkProfile(vkCommunity(account))).members;
    case 'youtube':
      return Number((await youtubeChannel(account.tokens.access)).statistics?.subscriberCount ?? 0);
    case 'tiktok':
      return (await tiktokUser(account.tokens.access)).follower_count ?? 0;
    case 'instagram':
      return (await instagramProfile(account.tokens.access, account.accountId)).followers_count ?? 0;
  }
}

const sum = (values: (number | null | undefined)[]) => values.reduce<number>((total, v) => total + (v ?? 0), 0);

/**
 * A network's numbers now: followers, and views and likes as account totals where the network gives
 * them (YouTube's views, TikTok's likes), else summed over the posts published from the panel
 */
export async function accountNumbers(db: Db, settings: SocialSettings, network: Network): Promise<Snapshot> {
  const account = await freshAccount(db, settings, network);
  const token = account.tokens.access;
  const ours = publishedIds(db, network, 50).map((p) => p.id);
  switch (network) {
    case 'telegram':
      return { followers: await telegramMembers(telegramChannel(account)), views: null, likes: null };
    case 'vk': {
      const community = vkCommunity(account);
      const [profile, posts] = await Promise.all([vkProfile(community), vkPostStats(community, ours)]);
      return { followers: profile.members, views: sum(posts.map((p) => p.views)), likes: sum(posts.map((p) => p.likes)) };
    }
    case 'youtube': {
      const [channel, videos] = await Promise.all([youtubeChannel(token), youtubeVideoStats(token, ours)]);
      return { followers: Number(channel.statistics?.subscriberCount ?? 0), views: Number(channel.statistics?.viewCount ?? 0), likes: sum(videos.map((v) => v.likes)) };
    }
    case 'tiktok': {
      const [user, videos] = await Promise.all([tiktokUser(token), tiktokVideoStats(token, ours)]);
      return { followers: user.follower_count ?? 0, views: sum(videos.map((v) => v.views)), likes: user.likes_count ?? 0 };
    }
    case 'instagram': {
      const [profile, media] = await Promise.all([instagramProfile(token, account.accountId), instagramMediaStats(token, ours)]);
      return { followers: profile.followers_count ?? 0, views: null, likes: sum(media.map((m) => m.likes)) };
    }
  }
}

/** Daily: today's numbers of the linked networks (a failure is logged, not thrown) */
export async function takeSnapshots(db: Db, settings: SocialSettings, log: (err: unknown) => void = () => {}) {
  for (const network of NETWORKS) {
    const account = getAccount(db, settings, network);
    if (!account || account.needsReconnect) continue;
    await accountNumbers(db, settings, network).then((numbers) => putSnapshot(db, network, numbers), log);
  }
}

export interface NetworkHistory {
  byDay: ({ date: string } & Snapshot)[];
  /** Today's numbers couldn't be taken */
  error?: string;
}

/** The linked networks' daily numbers for the Social tab's cards; today's are taken if missing */
export async function socialHistory(db: Db, settings: SocialSettings, days: number): Promise<Partial<Record<Network, NetworkHistory>>> {
  const result: Partial<Record<Network, NetworkHistory>> = {};
  await Promise.all(
    NETWORKS.map(async (network) => {
      const account = getAccount(db, settings, network);
      if (!account || account.needsReconnect) return;
      let error: string | undefined;
      const taken = db.prepare('SELECT json FROM social_snapshots WHERE network = ? AND day = ?').get(network, today()) as { json: string } | undefined;
      // A snapshot with only followers (taken before views and likes were recorded) is taken again
      if (!taken || !('views' in JSON.parse(taken.json))) {
        await accountNumbers(db, settings, network).then(
          (numbers) => putSnapshot(db, network, numbers),
          (err) => (error = err instanceof Error ? err.message : String(err))
        );
      }
      result[network] = { byDay: history(db, network, days), ...(error ? { error } : {}) };
    })
  );
  return result;
}

export interface TelegramStats {
  members: number;
  byDay: { date: string; followers: number }[];
}

export async function getTelegramStats(db: Db, settings: SocialSettings, days: number): Promise<TelegramStats> {
  const members = await followers(db, settings, 'telegram');
  // The live count is today's snapshot too, so the chart ends at it
  putSnapshot(db, 'telegram', { followers: members });
  return { members, byDay: snapshots(db, 'telegram', days) };
}

export async function getVkStats(db: Db, settings: SocialSettings, days: number, refresh = false): Promise<VkStats & { fetchedAt: number }> {
  const account = await freshAccount(db, settings, 'vk');
  const community = vkCommunity(account);
  const key = `vk:${community.groupId}:${days}`;
  const hit = cached<VkStats & { fetchedAt: number }>(db, key, refresh);
  if (hit) return hit;
  const stats = { ...(await vkStats(community, days)), fetchedAt: Date.now() };
  putSnapshot(db, 'vk', { followers: stats.members });
  cache(db, key, stats);
  return stats;
}

export interface ChannelStats {
  followers: number;
  /** Account totals: label → value */
  totals: { label: string; value: number }[];
  byDay: { date: string; followers: number }[];
  /** Our publications there, with the network's numbers (null where it gives none) */
  posts: { url: string | null; title: string; at: number; views: number | null; likes: number | null; comments: number | null }[];
  fetchedAt: number;
}

const label = (title: string, text: string) => title || text.split('\n')[0] || '—';

/** YouTube, TikTok or Instagram */
export async function getChannelStats(db: Db, settings: SocialSettings, network: 'youtube' | 'tiktok' | 'instagram', days: number, refresh = false): Promise<ChannelStats> {
  const account = await freshAccount(db, settings, network);
  const key = `${network}:${account.accountId}:${days}`;
  const hit = cached<ChannelStats>(db, key, refresh);
  if (hit) return { ...hit, byDay: snapshots(db, network, days) };

  const token = account.tokens.access;
  const ours = publishedIds(db, network);
  let count: number;
  let totals: ChannelStats['totals'];
  let numbers: Map<string, { views: number | null; likes: number | null; comments: number | null }>;
  if (network === 'youtube') {
    const [channel, videos] = await Promise.all([youtubeChannel(token), youtubeVideoStats(token, ours.map((p) => p.id))]);
    count = Number(channel.statistics?.subscriberCount ?? 0);
    totals = [
      { label: 'Подписчики', value: count },
      { label: 'Просмотры', value: Number(channel.statistics?.viewCount ?? 0) },
      { label: 'Видео', value: Number(channel.statistics?.videoCount ?? 0) },
    ];
    numbers = new Map(videos.map((v) => [v.id, v]));
  } else if (network === 'tiktok') {
    const [user, videos] = await Promise.all([tiktokUser(token), tiktokVideoStats(token, ours.map((p) => p.id))]);
    count = user.follower_count ?? 0;
    totals = [
      { label: 'Подписчики', value: count },
      { label: 'Лайки', value: user.likes_count ?? 0 },
      { label: 'Видео', value: user.video_count ?? 0 },
    ];
    numbers = new Map(videos.map((v) => [v.id, v]));
  } else {
    const [profile, media] = await Promise.all([instagramProfile(token, account.accountId), instagramMediaStats(token, ours.map((p) => p.id))]);
    count = profile.followers_count ?? 0;
    totals = [
      { label: 'Подписчики', value: count },
      { label: 'Публикации', value: profile.media_count ?? 0 },
    ];
    numbers = new Map(media.map((m) => [m.id, { views: null, likes: m.likes, comments: m.comments }]));
  }
  putSnapshot(db, network, { followers: count });
  const stats: ChannelStats = {
    followers: count,
    totals,
    byDay: [],
    posts: ours.map((p) => ({ url: p.url, title: label(p.title, p.text), at: p.at, views: null, likes: null, comments: null, ...numbers.get(p.id) })),
    fetchedAt: Date.now(),
  };
  cache(db, key, stats);
  return { ...stats, byDay: snapshots(db, network, days) };
}
