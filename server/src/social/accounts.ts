import type { Db } from '../db.js';
import { Network, NETWORK_NAMES, ReconnectError, SocialError, SocialSettings } from './common.js';
import { seal, unseal } from './crypto.js';

/**
 * Linked accounts, one per network. Tokens are encrypted with SOCIAL_SECRET; the rest (name, link,
 * avatar) is shown in the panel. `extra` holds what a network needs besides tokens (the Telegram
 * channel, the VK community, the TikTok username…).
 */
export interface Tokens {
  access: string;
  refresh?: string;
}

export interface Account {
  network: Network;
  accountId: string;
  name: string;
  url: string | null;
  avatar: string | null;
  tokens: Tokens;
  /** When the access token expires (unix ms), null if it doesn't */
  expiresAt: number | null;
  extra: Record<string, string>;
  needsReconnect: boolean;
  connectedAt: number;
}

/** What the panel sees: no tokens */
export type AccountView = Omit<Account, 'tokens'>;

export type NewAccount = Omit<Account, 'needsReconnect' | 'connectedAt'>;

interface Row {
  network: Network;
  account_id: string;
  name: string;
  url: string | null;
  avatar: string | null;
  secrets: string;
  expires_at: number | null;
  extra: string;
  needs_reconnect: number;
  connected_at: number;
}

function requireSecret(settings: SocialSettings) {
  if (!settings.secret) throw new SocialError('Задайте SOCIAL_SECRET в .env сервера: им шифруются токены', 503);
}

export function saveAccount(db: Db, settings: SocialSettings, account: NewAccount) {
  requireSecret(settings);
  db.prepare(
    `INSERT INTO social_accounts (network, account_id, name, url, avatar, secrets, expires_at, extra, needs_reconnect, connected_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
     ON CONFLICT(network) DO UPDATE SET account_id = excluded.account_id, name = excluded.name, url = excluded.url,
       avatar = excluded.avatar, secrets = excluded.secrets, expires_at = excluded.expires_at, extra = excluded.extra,
       needs_reconnect = 0, connected_at = excluded.connected_at`
  ).run(
    account.network,
    account.accountId,
    account.name,
    account.url,
    account.avatar,
    seal(JSON.stringify(account.tokens), settings.secret),
    account.expiresAt,
    JSON.stringify(account.extra),
    Date.now()
  );
}

function fromRow(row: Row, settings: SocialSettings): Account {
  let tokens: Tokens = { access: '' };
  let needsReconnect = row.needs_reconnect === 1;
  try {
    tokens = JSON.parse(unseal(row.secrets, settings.secret)) as Tokens;
  } catch {
    // SOCIAL_SECRET changed: the tokens can't be read any more
    needsReconnect = true;
  }
  return {
    network: row.network,
    accountId: row.account_id,
    name: row.name,
    url: row.url,
    avatar: row.avatar,
    tokens,
    expiresAt: row.expires_at,
    extra: JSON.parse(row.extra) as Record<string, string>,
    needsReconnect,
    connectedAt: row.connected_at,
  };
}

export function getAccount(db: Db, settings: SocialSettings, network: Network): Account | null {
  const row = db.prepare('SELECT * FROM social_accounts WHERE network = ?').get(network) as Row | undefined;
  return row ? fromRow(row, settings) : null;
}

/** The linked account, usable now (otherwise a clear error) */
export function requireAccount(db: Db, settings: SocialSettings, network: Network): Account {
  const account = getAccount(db, settings, network);
  if (!account) throw new SocialError(`${NETWORK_NAMES[network]} не подключён`, 409);
  if (account.needsReconnect) throw new ReconnectError(network);
  return account;
}

export function listAccounts(db: Db, settings: SocialSettings): AccountView[] {
  const rows = db.prepare('SELECT * FROM social_accounts').all() as Row[];
  return rows.map((row) => {
    const { tokens: _tokens, ...view } = fromRow(row, settings);
    return view;
  });
}

export function deleteAccount(db: Db, network: Network) {
  db.prepare('DELETE FROM social_accounts WHERE network = ?').run(network);
}

export function updateTokens(db: Db, settings: SocialSettings, network: Network, tokens: Tokens, expiresAt: number | null) {
  db.prepare('UPDATE social_accounts SET secrets = ?, expires_at = ?, needs_reconnect = 0 WHERE network = ?').run(
    seal(JSON.stringify(tokens), settings.secret),
    expiresAt,
    network
  );
}

export function updateAvatar(db: Db, network: Network, avatar: string | null) {
  db.prepare('UPDATE social_accounts SET avatar = ? WHERE network = ?').run(avatar, network);
}

export function updateExtra(db: Db, network: Network, extra: Record<string, string>) {
  db.prepare('UPDATE social_accounts SET extra = ? WHERE network = ?').run(JSON.stringify(extra), network);
}

export function markReconnect(db: Db, network: Network) {
  db.prepare('UPDATE social_accounts SET needs_reconnect = 1 WHERE network = ?').run(network);
}
