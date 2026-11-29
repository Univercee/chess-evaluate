import { fetch as undiciFetch, FormData as UndiciFormData, ProxyAgent } from 'undici';
import { Network, NETWORK_NAMES, SocialError, TIMEOUT_MS } from './common.js';

/**
 * Requests to the networks' APIs, some through a proxy (set in the admin panel, settings.ts): their
 * APIs may be blocked from the server's country. It is the proxy of telegram-api-proxy (the one
 * EasyMusic uses), on a server abroad: an HTTP proxy that opens CONNECT tunnels to the hosts in its
 * PROXY_HOSTS only, by password or through the SSH tunnel (social-tunnel). What goes through stays
 * inside TLS to the network. Without a proxy the global fetch is used (tests replace it).
 */
export const DEFAULT_PROXIED: readonly Network[] = ['youtube', 'tiktok', 'instagram', 'telegram'];

/** The hosts the proxy must let through (its PROXY_HOSTS): what these modules call */
export const PROXY_HOSTS = ['api.telegram.org', 'oauth2.googleapis.com', 'www.googleapis.com', '*.tiktokapis.com', 'api.instagram.com', 'graph.instagram.com'];

/** host:port of a proxy URL, without its password (for messages) */
export function proxyName(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}:${parsed.port}`;
  } catch {
    return '?';
  }
}

let proxy: { url: string; agent: ProxyAgent; networks: readonly Network[] } | null = null;

/** Points requests at the proxy (or none); networks: which go through it */
export function configureProxy(url: string, networks: readonly Network[] = DEFAULT_PROXIED) {
  if (!url) {
    proxy = null;
    return;
  }
  if (proxy?.url !== url) proxy = { url, agent: new ProxyAgent(url), networks };
  else proxy.networks = networks;
}

const proxied = (network: Network) => !!proxy && proxy.networks.includes(network);

/**
 * A multipart body for a request to this network: undici's own FormData when it goes through the
 * proxy (undici's fetch doesn't take Node's built-in one), the global one otherwise.
 */
export function formData(network: Network): FormData {
  return (proxied(network) ? new UndiciFormData() : new FormData()) as FormData;
}

export interface RequestOptions extends Omit<RequestInit, 'signal'> {
  timeout?: number;
}

export async function request(network: Network, url: string, { timeout = TIMEOUT_MS, ...init }: RequestOptions = {}): Promise<Response> {
  const signal = AbortSignal.timeout(timeout);
  const via = proxy && proxied(network) ? proxy : null;
  try {
    if (via) {
      // undici's own fetch, so the dispatcher option is honoured
      return (await undiciFetch(url, { ...(init as object), signal, dispatcher: via.agent } as never)) as unknown as Response;
    }
    return await fetch(url, { ...init, signal });
  } catch {
    const hint = via
      ? ` через прокси ${proxyName(via.url)} (проверьте его в разделе «Ключи и прокси»)`
      : network === 'vk'
        ? ''
        : ' (если API недоступен из страны сервера, настройте прокси в разделе «Ключи и прокси»)';
    throw new SocialError(`${NETWORK_NAMES[network]}: сервер не отвечает${hint}`, 502);
  }
}

/** Why a probe failed, in words for the panel (never the proxy's password) */
function probeFailure(err: unknown): string {
  // undici nests the reason a few causes deep ("Proxy response (403) !== 200 when HTTP Tunneling")
  const parts: string[] = [];
  for (let e: unknown = err, depth = 0; e instanceof Error && depth < 6; e = (e as { cause?: unknown }).cause, depth++) {
    parts.push(`${e.name} ${e.message} ${(e as { code?: string }).code ?? ''}`);
  }
  const text = parts.join(' ');
  if (/\(403\)/.test(text)) return 'прокси отказал: хоста нет в его PROXY_HOSTS или сервер не в PROXY_ALLOW';
  if (/\(407\)|\(401\)/.test(text)) return 'прокси не принял пароль';
  if (/ECONNREFUSED/.test(text)) return 'соединение отклонено';
  if (/ENOTFOUND|EAI_AGAIN/.test(text)) return 'адрес не найден (DNS)';
  if (/Timeout|aborted/i.test(text)) return 'нет ответа за 10 с';
  return 'не удалось соединиться';
}

/** Whether a host answers at all (any HTTP status), straight or through the given proxy */
export async function probe(url: string, proxyUrl: string | null): Promise<string> {
  const agent = proxyUrl ? new ProxyAgent(proxyUrl) : null;
  try {
    const init = { method: 'GET', redirect: 'manual' as const, signal: AbortSignal.timeout(10_000) };
    const response = agent ? await undiciFetch(url, { ...init, dispatcher: agent }) : await fetch(url, init);
    await response.body?.cancel().catch(() => {});
    return `ok (HTTP ${response.status})`;
  } catch (err) {
    return probeFailure(err);
  } finally {
    await agent?.close().catch(() => {});
  }
}

/** The answer's JSON, or null when it isn't JSON */
export async function json<T>(response: Response): Promise<T | null> {
  return (await response.json().catch(() => null)) as T | null;
}

/** application/x-www-form-urlencoded body from the defined values */
export function form(params: Record<string, string | number | boolean | undefined | null>): URLSearchParams {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null) body.set(key, String(value));
  return body;
}
