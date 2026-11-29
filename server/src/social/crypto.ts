import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Tokens of the linked accounts are kept encrypted (AES-256-GCM, a key derived from SOCIAL_SECRET),
 * so a copy of the database (backups) doesn't give access to the networks. The same secret signs
 * the temporary public links to media that Instagram downloads.
 */
const key = (secret: string, purpose: string) => createHash('sha256').update(`${purpose}:${secret}`).digest();

export function seal(plain: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(secret, 'tokens'), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), data.toString('base64url')].join('.');
}

export function unseal(sealed: string, secret: string): string {
  const [version, iv, tag, data] = sealed.split('.');
  if (version !== 'v1' || !iv || !tag || data === undefined) throw new Error('unknown token format');
  const decipher = createDecipheriv('aes-256-gcm', key(secret, 'tokens'), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
}

export function sign(value: string, secret: string): string {
  return createHmac('sha256', key(secret, 'media')).update(value).digest('base64url');
}

export function verify(value: string, signature: string, secret: string): boolean {
  const expected = Buffer.from(sign(value, secret));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** Random URL-safe string (OAuth state, PKCE verifier) */
export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');

/** PKCE S256 challenge of a verifier */
export const pkceChallenge = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');
