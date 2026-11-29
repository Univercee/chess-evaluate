import type { Db } from '../db.js';
import { Account, getAccount, markReconnect, requireAccount, saveAccount, updateTokens } from './accounts.js';
import type { OAuthProvider } from './adapter.js';
import { isOAuthNetwork, Network, NETWORK_NAMES, OAuthNetwork, ReconnectError, requireKeys, SocialError, SocialSettings } from './common.js';
import { pkceChallenge, randomToken } from './crypto.js';
import { instagramOAuth } from './instagram.js';
import { tiktokOAuth } from './tiktok.js';
import { youtubeOAuth } from './youtube.js';

/**
 * Linking accounts through OAuth, the same flow for every network: the panel asks for the login
 * address (a one-time state, kept 10 minutes, with a PKCE verifier), the network sends the browser
 * back to the public callback, which trusts nothing but that state: the session cookie is
 * SameSite=Strict, so it doesn't come with a redirect from another site.
 */
export const PROVIDERS: Record<OAuthNetwork, OAuthProvider> = {
  youtube: youtubeOAuth,
  tiktok: tiktokOAuth,
  instagram: instagramOAuth,
};

const STATE_TTL_MS = 10 * 60_000;

export const redirectUri = (settings: SocialSettings, network: OAuthNetwork) => `${settings.publicUrl}/api/social/oauth/${network}/callback`;

export function startLogin(db: Db, settings: SocialSettings, network: Network, now = Date.now()): string {
  if (!isOAuthNetwork(network)) throw new SocialError(`${NETWORK_NAMES[network]} подключается токеном, а не входом`, 400);
  requireKeys(settings, network);
  db.prepare('DELETE FROM social_oauth_states WHERE created_at < ?').run(now - STATE_TTL_MS);
  const state = randomToken();
  const verifier = randomToken(48);
  db.prepare('INSERT INTO social_oauth_states (state, network, verifier, created_at) VALUES (?, ?, ?, ?)').run(state, network, verifier, now);
  return PROVIDERS[network].authorizeUrl(settings, { state, redirectUri: redirectUri(settings, network), challenge: pkceChallenge(verifier) });
}

/** The callback: checks and spends the state, exchanges the code, saves the account */
export async function finishLogin(
  db: Db,
  settings: SocialSettings,
  network: string,
  query: { code?: string; state?: string; error?: string; error_description?: string },
  now = Date.now()
): Promise<OAuthNetwork> {
  if (!isOAuthNetwork(network as Network)) throw new SocialError('Неизвестная сеть', 404);
  const oauthNetwork = network as OAuthNetwork;
  const row = query.state
    ? (db.prepare('SELECT network, verifier, created_at FROM social_oauth_states WHERE state = ?').get(query.state) as
        | { network: string; verifier: string; created_at: number }
        | undefined)
    : undefined;
  // One use only, whatever happens next
  if (query.state) db.prepare('DELETE FROM social_oauth_states WHERE state = ?').run(query.state);
  if (!row || row.network !== network || now - row.created_at > STATE_TTL_MS) {
    throw new SocialError('Вход устарел или начат не из админки: подключите аккаунт ещё раз', 400);
  }
  if (query.error || !query.code) {
    throw new SocialError(`${NETWORK_NAMES[oauthNetwork]}: вход отменён${query.error_description ? ` (${query.error_description})` : ''}`, 400);
  }
  requireKeys(settings, oauthNetwork);
  const linked = await PROVIDERS[oauthNetwork].exchange(settings, { code: query.code, redirectUri: redirectUri(settings, oauthNetwork), verifier: row.verifier });
  saveAccount(db, settings, { network: oauthNetwork, ...linked });
  return oauthNetwork;
}

/**
 * The linked account with a usable access token: refreshed when it is about to expire. A refused
 * refresh marks the account for relinking.
 */
export async function freshAccount(db: Db, settings: SocialSettings, network: Network, now = Date.now()): Promise<Account> {
  const account = requireAccount(db, settings, network);
  if (!isOAuthNetwork(network) || account.expiresAt === null) return account;
  const provider = PROVIDERS[network];
  if (account.expiresAt - now > provider.refreshAheadMs) return account;
  try {
    const { tokens, expiresAt } = await provider.refresh(settings, account);
    updateTokens(db, settings, network, tokens, expiresAt);
    return { ...account, tokens, expiresAt };
  } catch (err) {
    if (err instanceof ReconnectError) markReconnect(db, network);
    // A token that still works is used while the network's refresh endpoint is down
    if (!(err instanceof ReconnectError) && account.expiresAt > now) return account;
    throw err;
  }
}

/** Daily: refreshes tokens due for it (Instagram's 60-day tokens are refreshed weeks ahead) */
export async function refreshTokens(db: Db, settings: SocialSettings, log: (err: unknown) => void = () => {}) {
  for (const network of Object.keys(PROVIDERS) as OAuthNetwork[]) {
    const account = getAccount(db, settings, network);
    if (!account || account.needsReconnect) continue;
    await freshAccount(db, settings, network).catch(log);
  }
}
