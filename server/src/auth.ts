import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { verify } from '@node-rs/argon2';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from './db.js';

/**
 * One admin, password login. A session is a random token in an HttpOnly, SameSite=Strict cookie;
 * the database keeps only its SHA-256, so a leaked database can't be used to log in.
 */
export const SESSION_COOKIE = 'session';
const SESSION_DAYS = 7;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

function equalStrings(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  // Compare in constant time; lengths differing is a mismatch either way
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function checkCredentials(user: string, password: string, expectedUser: string, passwordHash: string) {
  // Verify the password even for a wrong user name, so timing doesn't reveal which was wrong
  const passwordOk = await verify(passwordHash, password).catch(() => false);
  return equalStrings(user, expectedUser) && passwordOk;
}

export function createSession(db: Db) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = Date.now() + SESSION_MS;
  db.prepare('INSERT INTO sessions (token_hash, expires_at) VALUES (?, ?)').run(hashToken(token), expiresAt);
  return { token, maxAge: SESSION_MS / 1000 };
}

export function deleteSession(db: Db, token: string | undefined) {
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
}

export function isValidSession(db: Db, token: string | undefined) {
  if (!token) return false;
  const row = db.prepare('SELECT expires_at FROM sessions WHERE token_hash = ?').get(hashToken(token)) as
    | { expires_at: number }
    | undefined;
  return !!row && row.expires_at > Date.now();
}

export function purgeExpiredSessions(db: Db) {
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
}

/** The session token from the request's Cookie header */
export function readSessionCookie(request: FastifyRequest): string | undefined {
  for (const part of (request.headers.cookie ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at < 0 || part.slice(0, at).trim() !== SESSION_COOKIE) continue;
    try {
      return decodeURIComponent(part.slice(at + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/** Set-Cookie value for the session; maxAge 0 clears it. The token is base64url, so it needs no encoding */
export function sessionCookie(token: string, maxAge: number, secure: boolean) {
  return `${SESSION_COOKIE}=${token}; Max-Age=${maxAge}; Path=/; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;
}

/** Counts attempts per client within a fixed window: true while the client is within the limit */
export function attemptLimiter(max: number, windowMs: number) {
  const clients = new Map<string, { count: number; resetAt: number }>();
  return (key: string) => {
    const now = Date.now();
    for (const [client, entry] of clients) if (entry.resetAt <= now) clients.delete(client);
    const entry = clients.get(key) ?? { count: 0, resetAt: now + windowMs };
    entry.count++;
    clients.set(key, entry);
    return entry.count <= max;
  };
}

/** preHandler for the admin API: 401 without a valid session */
export function requireSession(db: Db) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (!isValidSession(db, readSessionCookie(request))) {
      await reply.code(401).send({ error: 'Требуется вход' });
    }
  };
}
