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

/** preHandler for the admin API: 401 without a valid session */
export function requireSession(db: Db) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (!isValidSession(db, request.cookies[SESSION_COOKIE])) {
      await reply.code(401).send({ error: 'Требуется вход' });
    }
  };
}
