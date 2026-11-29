import type { Db } from '../db.js';
import type { Account, Tokens } from './accounts.js';
import type { Kind, SocialSettings, StoredFile } from './common.js';

/**
 * What every network module provides: publishing a publication of a kind it takes, and for
 * networks that finish on their side (TikTok, Instagram) a later check. OAuth networks also log in
 * and refresh their tokens.
 */
export interface PostOptions {
  youtubePrivacy?: 'public' | 'unlisted' | 'private';
  /** One of the account's privacy_level_options (creator_info) */
  tiktokPrivacy?: string;
  tiktokComments?: boolean;
  tiktokDuet?: boolean;
  tiktokStitch?: boolean;
  /**
   * Commercial content disclosure, required by TikTok's posting rules: promoting the creator's own
   * business (labelled "Promotional content") or a paid partnership with a brand ("Paid
   * partnership", which can't be private)
   */
  tiktokBrandOrganic?: boolean;
  tiktokBrandContent?: boolean;
}

export interface Publication {
  kind: Kind;
  title: string;
  text: string;
  media: StoredFile | null;
  cover: StoredFile | null;
  options: PostOptions;
}

export interface PublishContext {
  db: Db;
  settings: SocialSettings;
  account: Account;
  publication: Publication;
}

export type PublishResult =
  | { status: 'published'; url: string | null; externalId?: string; warning?: string }
  | { status: 'processing'; ref: string; externalId?: string; warning?: string };

export type CheckResult = { status: 'published'; url: string | null; externalId?: string } | { status: 'processing' } | { status: 'failed'; error: string };

export interface Adapter {
  publish(context: PublishContext): Promise<PublishResult>;
  check?(context: PublishContext, ref: string): Promise<CheckResult>;
}

/** An account as an OAuth login returns it */
export interface LinkedAccount {
  accountId: string;
  name: string;
  url: string | null;
  avatar: string | null;
  tokens: Tokens;
  expiresAt: number | null;
  extra: Record<string, string>;
}

export interface OAuthProvider {
  /** The network's login page */
  authorizeUrl(settings: SocialSettings, params: { state: string; redirectUri: string; challenge: string }): string;
  /** Code → tokens → the account */
  exchange(settings: SocialSettings, params: { code: string; redirectUri: string; verifier: string }): Promise<LinkedAccount>;
  /** New tokens before the access token expires */
  refresh(settings: SocialSettings, account: Account): Promise<{ tokens: Tokens; expiresAt: number | null }>;
  /** Refresh this long before expiry */
  refreshAheadMs: number;
}

/** A publication's text with its title on top (networks without a separate title field) */
export const withTitle = ({ title, text }: Pick<Publication, 'title' | 'text'>) => (title && text ? `${title}\n\n${text}` : title || text);
