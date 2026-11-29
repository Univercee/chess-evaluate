import { hash } from '@node-rs/argon2';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { AppConfig, buildApp } from '../src/app.js';
import { openDb } from '../src/db.js';

export const USER = 'admin';
export const PASSWORD = 'correct horse battery staple';
const SEO_DEFAULTS = fileURLToPath(new URL('../../seo.defaults.json', import.meta.url));

let passwordHash: Promise<string> | undefined;

/**
 * The app on a fresh database in a temporary folder, called with app.inject() (no port, no network).
 * `adminPage`: serve a stand-in admin panel (index.html) to test the single-page fallback.
 */
export async function makeApp(overrides: Partial<AppConfig> = {}, { adminPage = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'chess-admin-test-'));
  const adminDir = join(dir, 'admin');
  if (adminPage) {
    mkdirSync(adminDir);
    writeFileSync(join(adminDir, 'index.html'), '<!doctype html><title>admin panel</title>');
  }
  passwordHash ??= hash(PASSWORD);
  const config: AppConfig = {
    PORT: 0,
    DATA_DIR: dir,
    ADMIN_USER: USER,
    ADMIN_PASSWORD_HASH: await passwordHash,
    SITE_URL: 'https://chess.example.test',
    COOKIE_SECURE: true,
    GITHUB_TOKEN: '',
    GITHUB_REPO: '',
    GITHUB_REF: 'master',
    GITHUB_WORKFLOW: 'deploy-site.yml',
    YANDEX_METRIKA_TOKEN: '',
    TELEGRAM_BOT_TOKEN: '',
    TELEGRAM_CHANNEL: '',
    VK_TOKEN: '',
    VK_GROUP_ID: '',
    POSTIZ_URL: '',
    SEO_DEFAULTS_FILE: undefined,
    seoDefaultsFile: SEO_DEFAULTS,
    adminDir,
    ...overrides,
  };
  const db = openDb(dir);
  const app = await buildApp(config, db, { logLevel: 'silent' });
  const close = async () => {
    await app.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  };
  return { app, db, close, config };
}

/** Logs in and returns the Cookie header for the session */
export async function login(app: FastifyInstance): Promise<string> {
  const response = await app.inject({ method: 'POST', url: '/api/admin/login', payload: { username: USER, password: PASSWORD } });
  const session = response.cookies.find((cookie) => cookie.name === 'session');
  if (response.statusCode !== 200 || !session) throw new Error(`login failed: ${response.statusCode} ${response.body}`);
  return `session=${session.value}`;
}

/** A fetch stand-in answering by URL; records the calls */
export function fakeFetch(handler: (url: string, init: RequestInit) => { status?: number; body?: unknown }) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = async (input: string | URL, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    const { status = 200, body = {} } = handler(url, init);
    return new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  };
  return { fetch, calls };
}
