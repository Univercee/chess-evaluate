import { z } from 'zod';
import type { Db } from '../db.js';
import { getSetting, putSetting } from '../db.js';
import { Network, NETWORK_NAMES, NETWORKS, OAuthNetwork, SocialError, SocialSettings } from './common.js';
import { seal, unseal } from './crypto.js';
import { configureProxy, DEFAULT_PROXIED, probe, PROXY_HOSTS, proxyName } from './http.js';

/**
 * The networks' app keys and the proxy, set in the admin panel ("Ключи и прокси") and kept in the
 * database: secrets (app secrets, the proxy URL with its password) encrypted with SOCIAL_SECRET,
 * which stays in .env with ADMIN_PUBLIC_URL (the redirect URIs registered with the networks) and
 * the SSH tunnel (a container and a key file on the server). The panel never gets a secret back:
 * only whether it is set and its last characters. Each change is logged.
 */
export interface BaseSettings {
  dataDir: string;
  publicUrl: string;
  secret: string;
}

interface AppKeys {
  id: string;
  /** Sealed */
  secret?: string;
  /** Instagram: the Facebook Login for Business configuration's id (not a secret) */
  config?: string;
}

interface Stored {
  apps: Partial<Record<OAuthNetwork, AppKeys>>;
  proxy: { url?: string; networks: Network[] };
}

const KEY = 'social';
const LOG_KEPT = 50;

const stored = (db: Db): Stored => {
  const value = getSetting<Partial<Stored>>(db, KEY)?.value;
  return { apps: value?.apps ?? {}, proxy: { networks: value?.proxy?.networks ?? [...DEFAULT_PROXIED], url: value?.proxy?.url } };
};

function open(sealed: string | undefined, secret: string): string {
  if (!sealed || !secret) return '';
  try {
    return unseal(sealed, secret);
  } catch {
    // SOCIAL_SECRET changed: the value has to be entered again
    return '';
  }
}

/** The settings in use now (also points the proxy of http.ts at them) */
export function resolveSettings(db: Db, base: BaseSettings): SocialSettings {
  const { apps, proxy } = stored(db);
  const app = (network: OAuthNetwork) => ({ id: apps[network]?.id ?? '', secret: open(apps[network]?.secret, base.secret) });
  const settings: SocialSettings = {
    ...base,
    proxyUrl: open(proxy.url, base.secret),
    proxyNetworks: proxy.networks,
    google: { clientId: app('youtube').id, clientSecret: app('youtube').secret },
    tiktok: { clientKey: app('tiktok').id, clientSecret: app('tiktok').secret },
    instagram: { appId: app('instagram').id, appSecret: app('instagram').secret, configId: apps.instagram?.config ?? '' },
  };
  configureProxy(settings.proxyUrl, settings.proxyNetworks);
  return settings;
}

export interface SettingsView {
  /** Whether secrets can be stored (SOCIAL_SECRET is set) */
  canStore: boolean;
  publicUrl: string;
  redirectUris: Record<OAuthNetwork, string>;
  apps: Record<OAuthNetwork, { id: string; secret: string | null; config?: string }>;
  proxy: { set: boolean; name: string | null; networks: Network[] };
  /** What the proxy must let through (its PROXY_HOSTS) */
  proxyHosts: string[];
  log: { at: number; text: string }[];
}

/** A secret as the panel may see it: set or not, and its end */
const hint = (value: string) => (value ? `…${value.slice(-4)}` : null);

export function settingsView(db: Db, base: BaseSettings): SettingsView {
  const settings = resolveSettings(db, base);
  return {
    canStore: !!base.secret,
    publicUrl: base.publicUrl,
    redirectUris: {
      youtube: `${base.publicUrl}/api/social/oauth/youtube/callback`,
      tiktok: `${base.publicUrl}/api/social/oauth/tiktok/callback`,
      instagram: `${base.publicUrl}/api/social/oauth/instagram/callback`,
    },
    apps: {
      youtube: { id: settings.google.clientId, secret: hint(settings.google.clientSecret) },
      tiktok: { id: settings.tiktok.clientKey, secret: hint(settings.tiktok.clientSecret) },
      instagram: { id: settings.instagram.appId, secret: hint(settings.instagram.appSecret), config: settings.instagram.configId },
    },
    proxy: { set: !!settings.proxyUrl, name: settings.proxyUrl ? proxyName(settings.proxyUrl) : null, networks: [...settings.proxyNetworks] },
    proxyHosts: PROXY_HOSTS,
    log: getSetting<{ at: number; text: string }[]>(db, `${KEY}:log`)?.value ?? [],
  };
}

const PROXY_URL = /^http:\/\/([^@/\s]+@)?[^@/:\s]+:\d+\/?$/;

/** A secret field: absent keeps it, '' clears it, a value replaces it */
const secretField = z.string().trim().max(500).optional();
const appInput = z
  .object({ id: z.string().trim().max(300).optional(), secret: secretField, config: z.string().trim().regex(/^\d*$/, 'Только цифры').max(40).optional() })
  .optional();

export const settingsInput = z.object({
  apps: z.object({ youtube: appInput, tiktok: appInput, instagram: appInput }).default({}),
  proxy: z
    .object({
      url: z
        .string()
        .trim()
        .refine((v) => v === '' || PROXY_URL.test(v), 'Адрес вида http://user:password@host:port или http://social-tunnel:8888')
        .optional(),
      networks: z.array(z.enum(NETWORKS)).optional(),
    })
    .default({}),
});

const APP_NAMES: Record<OAuthNetwork, string> = { youtube: 'YouTube (Google)', tiktok: 'TikTok', instagram: 'Instagram (Meta)' };

export function updateSettings(db: Db, base: BaseSettings, raw: unknown) {
  const input = settingsInput.parse(raw);
  const current = stored(db);
  const changes: string[] = [];
  const needsSecret = () => {
    if (!base.secret) throw new SocialError('Задайте SOCIAL_SECRET в .env сервера: им шифруются ключи', 503);
  };
  for (const network of ['youtube', 'tiktok', 'instagram'] as const) {
    const change = input.apps[network];
    if (!change) continue;
    const app: AppKeys = { ...(current.apps[network] ?? { id: '' }) };
    if (change.id !== undefined && change.id !== app.id) {
      app.id = change.id;
      changes.push(`${APP_NAMES[network]}: id приложения ${change.id ? 'изменён' : 'удалён'}`);
    }
    if (change.config !== undefined && network === 'instagram' && change.config !== (app.config ?? '')) {
      app.config = change.config;
      changes.push(`${APP_NAMES[network]}: Configuration ID ${change.config ? 'изменён' : 'удалён'}`);
    }
    if (change.secret !== undefined) {
      if (change.secret) {
        needsSecret();
        app.secret = seal(change.secret, base.secret);
        changes.push(`${APP_NAMES[network]}: секрет приложения изменён`);
      } else if (app.secret) {
        delete app.secret;
        changes.push(`${APP_NAMES[network]}: секрет приложения удалён`);
      }
    }
    current.apps[network] = app;
  }
  if (input.proxy.url !== undefined) {
    if (input.proxy.url) {
      needsSecret();
      current.proxy.url = seal(input.proxy.url, base.secret);
      changes.push(`Прокси: адрес изменён (${proxyName(input.proxy.url)})`);
    } else if (current.proxy.url) {
      delete current.proxy.url;
      changes.push('Прокси: отключён');
    }
  }
  if (input.proxy.networks) {
    const networks = NETWORKS.filter((n) => input.proxy.networks!.includes(n));
    if (networks.join() !== current.proxy.networks.join()) {
      current.proxy.networks = networks;
      changes.push(`Прокси: через него ${networks.length ? networks.map((n) => NETWORK_NAMES[n]).join(', ') : 'ничего'}`);
    }
  }
  putSetting(db, KEY, current);
  if (changes.length) {
    const log = getSetting<{ at: number; text: string }[]>(db, `${KEY}:log`)?.value ?? [];
    const at = Date.now();
    putSetting(db, `${KEY}:log`, [...changes.map((text) => ({ at, text })), ...log].slice(0, LOG_KEPT));
  }
  return settingsView(db, base);
}

export interface ProxyCheck {
  host: string;
  /** Straight from this server */
  direct: string;
  /** Through the proxy, if one is set */
  proxy: string | null;
}

/** Can this server reach each host the networks need: directly, and through the proxy */
export async function checkConnections(settings: SocialSettings): Promise<ProxyCheck[]> {
  const hosts = [...PROXY_HOSTS.map((h) => h.replace(/^\*\./, 'open.')), 'api.vk.com'];
  return Promise.all(
    hosts.map(async (host) => ({
      host,
      direct: await probe(`https://${host}/`, null),
      proxy: settings.proxyUrl && host !== 'api.vk.com' ? await probe(`https://${host}/`, settings.proxyUrl) : null,
    }))
  );
}
