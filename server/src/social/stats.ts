import type { Db } from '../db.js';
import { isConfigured, SocialConfig } from './common.js';
import { telegramMembers } from './telegram.js';
import { vkProfile, vkStats, VkStats } from './vk.js';

/**
 * Statistics of the networks. Telegram's Bot API gives only the subscriber count, so a daily
 * snapshot (housekeeping) builds its history; VK has its own statistics (stats.get), cached for
 * CACHE_MS like Metrica's, and the daily snapshot of its members as well.
 */
const CACHE_MS = 10 * 60 * 1000;

const today = () => new Date().toISOString().slice(0, 10);

function putSnapshot(db: Db, network: string, value: unknown, day = today()) {
  db.prepare(
    'INSERT INTO social_snapshots (network, day, json) VALUES (?, ?, ?) ON CONFLICT(network, day) DO UPDATE SET json = excluded.json'
  ).run(network, day, JSON.stringify(value));
}

function snapshots<T>(db: Db, network: string, days: number): { date: string; value: T }[] {
  const from = new Date(Date.now() - (days - 1) * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const rows = db.prepare('SELECT day, json FROM social_snapshots WHERE network = ? AND day >= ? ORDER BY day').all(network, from) as {
    day: string;
    json: string;
  }[];
  return rows.map((row) => ({ date: row.day, value: JSON.parse(row.json) as T }));
}

/** Daily: today's subscriber counts of the connected networks (a failure is logged, not thrown) */
export async function takeSnapshots(db: Db, config: SocialConfig, log: (err: unknown) => void = () => {}) {
  if (isConfigured(config, 'telegram')) {
    await telegramMembers(config.telegram).then((members) => putSnapshot(db, 'telegram', { members }), log);
  }
  if (isConfigured(config, 'vk')) {
    await vkProfile(config.vk).then((profile) => putSnapshot(db, 'vk', { members: profile.members }), log);
  }
}

export interface TelegramStats {
  members: number;
  byDay: { date: string; members: number }[];
}

export async function getTelegramStats(db: Db, config: SocialConfig, days: number): Promise<TelegramStats> {
  const members = await telegramMembers(config.telegram);
  // The live count is today's snapshot too, so the chart ends at it
  putSnapshot(db, 'telegram', { members });
  return { members, byDay: snapshots<{ members: number }>(db, 'telegram', days).map((s) => ({ date: s.date, members: s.value.members })) };
}

export async function getVkStats(db: Db, config: SocialConfig, days: number, refresh = false): Promise<VkStats & { fetchedAt: number }> {
  const key = `vk:${config.vk.groupId}:${days}`;
  if (!refresh) {
    const cached = db.prepare('SELECT json, fetched_at FROM stats_cache WHERE query = ?').get(key) as { json: string; fetched_at: number } | undefined;
    if (cached && Date.now() - cached.fetched_at < CACHE_MS) return JSON.parse(cached.json);
  }
  const stats = { ...(await vkStats(config.vk, days)), fetchedAt: Date.now() };
  putSnapshot(db, 'vk', { members: stats.members });
  db.prepare(
    'INSERT INTO stats_cache (query, json, fetched_at) VALUES (?, ?, ?) ON CONFLICT(query) DO UPDATE SET json = excluded.json, fetched_at = excluded.fetched_at'
  ).run(key, JSON.stringify(stats), stats.fetchedAt);
  return stats;
}
