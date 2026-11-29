/**
 * Shared pieces of the social networks module (Telegram and VK through their own APIs; YouTube,
 * TikTok and Instagram are managed in Postiz, a separate service the admin panel links to).
 */

export const NETWORKS = ['telegram', 'vk'] as const;
export type Network = (typeof NETWORKS)[number];

export const NETWORK_NAMES: Record<Network, string> = { telegram: 'Telegram', vk: 'ВКонтакте' };

/** An upstream API failed or isn't configured; the message is shown in the admin panel (Russian) */
export class SocialError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

/** The settings each network needs (server/.env) */
export interface SocialConfig {
  telegram: { token: string; channel: string };
  vk: { token: string; groupId: string };
}

export function isConfigured(config: SocialConfig, network: Network): boolean {
  return network === 'telegram' ? !!(config.telegram.token && config.telegram.channel) : !!(config.vk.token && config.vk.groupId);
}

export function requireConfigured(config: SocialConfig, network: Network) {
  if (!isConfigured(config, network)) {
    const keys = network === 'telegram' ? 'TELEGRAM_BOT_TOKEN и TELEGRAM_CHANNEL' : 'VK_TOKEN и VK_GROUP_ID';
    throw new SocialError(`${NETWORK_NAMES[network]} не подключён: задайте ${keys} в .env сервера`, 503);
  }
}

/** A file to upload: its bytes, type and name */
export interface MediaFile {
  bytes: Buffer;
  type: string;
  name: string;
}

export const isVideo = (type: string) => type.startsWith('video/');

/** Text limits: a Telegram caption under media is shorter than a message */
export const LIMITS = {
  telegram: { text: 4096, caption: 1024 },
  vk: { text: 16384, caption: 16384 },
} as const;

export const TIMEOUT_MS = 30_000;
/** Uploads of videos take longer */
export const UPLOAD_TIMEOUT_MS = 180_000;
