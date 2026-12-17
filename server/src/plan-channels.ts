import { Kind, KINDS, Network } from './social/common.js';

/**
 * The content plan's columns and what they publish: plain data with no server dependencies, so the
 * admin panel imports the same values (src/plan.ts re-exports them).
 */

/** The table's columns; YouTube's videos and Shorts are different content */
export const CHANNELS = ['youtube', 'shorts', 'tiktok', 'instagram', 'vk', 'telegram', 'boosty', 'patreon'] as const;
export type Channel = (typeof CHANNELS)[number];

export const RUBRICS = ['devlog', 'game', 'animation', 'other'] as const;
export type Rubric = (typeof RUBRICS)[number];

/** What a column can publish (Instagram: a Reel or a feed post, as separate posts of the plan) */
export const CHANNEL_KINDS: Record<Channel, readonly Kind[]> = {
  youtube: ['video'],
  shorts: ['short'],
  tiktok: ['short'],
  instagram: ['short', 'post'],
  vk: KINDS,
  telegram: KINDS,
  boosty: [],
  patreon: [],
};

/** The network behind a column (Boosty and Patreon have none: marked by hand) */
export const NETWORK_OF: Partial<Record<Channel, Network>> = {
  youtube: 'youtube',
  shorts: 'youtube',
  tiktok: 'tiktok',
  instagram: 'instagram',
  vk: 'vk',
  telegram: 'telegram',
};

/** Deadlines are whole days, in this time zone */
export const PLAN_TIME_ZONE = 'Europe/Moscow';

/** The day (YYYY-MM-DD) of a moment in the plan's time zone */
export function planDay(ms: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: PLAN_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);
}

/** The plan's column a network's publication fills */
export function channelOf(network: Network, kind: Kind): Channel {
  return network === 'youtube' && kind === 'short' ? 'shorts' : network;
}
