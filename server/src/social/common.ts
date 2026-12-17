/**
 * Shared pieces of the social networks module: five networks, linked in the admin panel (YouTube,
 * TikTok and Instagram through OAuth, Telegram and VK with a token typed in), and three kinds of
 * publication, each going to the networks that take it.
 */

export const NETWORKS = ['youtube', 'tiktok', 'instagram', 'telegram', 'vk'] as const;
export type Network = (typeof NETWORKS)[number];

export const NETWORK_NAMES: Record<Network, string> = {
  youtube: 'YouTube',
  tiktok: 'TikTok',
  instagram: 'Instagram',
  telegram: 'Telegram',
  vk: 'ВКонтакте',
};

/** Networks linked through OAuth (their apps' keys in server/.env); the others take a token in the panel */
export const OAUTH_NETWORKS = ['youtube', 'tiktok', 'instagram'] as const;
export type OAuthNetwork = (typeof OAUTH_NETWORKS)[number];
export const isOAuthNetwork = (network: Network): network is OAuthNetwork => (OAUTH_NETWORKS as readonly string[]).includes(network);

export const KINDS = ['video', 'short', 'post'] as const;
export type Kind = (typeof KINDS)[number];

export const KIND_NAMES: Record<Kind, string> = { video: 'Видео', short: 'Короткое видео', post: 'Пост' };

/** Where each kind goes */
export const KIND_NETWORKS: Record<Kind, readonly Network[]> = {
  video: ['youtube', 'telegram', 'vk'],
  short: ['tiktok', 'instagram', 'youtube', 'vk', 'telegram'],
  post: ['instagram', 'telegram', 'vk'],
};

/** An upstream API failed or isn't set up; the message is shown in the admin panel (Russian) */
export class SocialError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

/**
 * The account must be linked again (a revoked or expired token). Not 401: that is the admin's own
 * session, and the panel answers it with the login form.
 */
export class ReconnectError extends SocialError {
  constructor(network: Network, reason = 'доступ отозван или истёк') {
    super(`${NETWORK_NAMES[network]}: ${reason}, подключите аккаунт заново`, 409);
  }
}

/**
 * The settings in use: from .env (data folder, public address, the encryption key) and from the
 * admin panel (the apps' keys and the proxy, stored encrypted: settings.ts)
 */
export interface SocialSettings {
  dataDir: string;
  /** The admin server's public address: OAuth redirects and media links for Instagram */
  publicUrl: string;
  /** Encrypts the tokens and keys in the database and signs media links */
  secret: string;
  /** The proxy abroad, if set, and which networks go through it */
  proxyUrl: string;
  proxyNetworks: readonly Network[];
  google: { clientId: string; clientSecret: string };
  tiktok: { clientKey: string; clientSecret: string };
  /** The Meta app (Instagram API with Unified login) and its Facebook Login for Business configuration */
  instagram: { appId: string; appSecret: string; configId: string };
}

/** What an OAuth network still needs before linking, or null when it is all there */
export function missingKeys(settings: SocialSettings, network: Network): string | null {
  if (!isOAuthNetwork(network)) return settings.secret ? null : 'SOCIAL_SECRET в .env сервера';
  const server: string[] = [];
  if (!settings.secret) server.push('SOCIAL_SECRET');
  if (!settings.publicUrl) server.push('ADMIN_PUBLIC_URL');
  if (server.length) return `${server.join(', ')} в .env сервера`;
  const app =
    network === 'youtube'
      ? settings.google.clientId && settings.google.clientSecret
      : network === 'tiktok'
        ? settings.tiktok.clientKey && settings.tiktok.clientSecret
        : settings.instagram.appId && settings.instagram.appSecret && settings.instagram.configId;
  return app ? null : 'ключи приложения в разделе «Ключи и прокси»';
}

export function requireKeys(settings: SocialSettings, network: Network) {
  const missing = missingKeys(settings, network);
  if (missing) throw new SocialError(`${NETWORK_NAMES[network]}: задайте ${missing}`, 503);
}

/** A stored upload: its file on disk and what the panel measured of a video */
export interface StoredFile {
  id: string;
  name: string;
  type: string;
  size: number;
  path: string;
  width: number | null;
  height: number | null;
  /** Seconds */
  duration: number | null;
}

export const isVideo = (type: string) => type.startsWith('video/');

/** Ids in batches of an API's limit per request */
export function batches<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
  return result;
}

/** Text limits per network: a Telegram caption under media is shorter than a message */
export const LIMITS = {
  telegram: { text: 4096, caption: 1024 },
  vk: { text: 16384, caption: 16384 },
  youtube: { text: 5000, caption: 5000 },
  tiktok: { text: 2200, caption: 2200 },
  instagram: { text: 2200, caption: 2200 },
} satisfies Record<Network, { text: number; caption: number }>;

export const TITLE_MAX = 100;
/** The Bot API takes uploads up to 50 MB */
export const TELEGRAM_MAX_BYTES = 50 * 1024 * 1024;

export const TIMEOUT_MS = 30_000;
/** One upload request (a whole file, or one chunk of a large video) */
export const UPLOAD_TIMEOUT_MS = 15 * 60_000;
