import Database from 'better-sqlite3';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

export type Db = Database.Database;

/** Open (and create) the database in DATA_DIR */
export function openDb(dataDir: string): Db {
  mkdirSync(dataDir, { recursive: true });
  const db = new Database(join(dataDir, 'admin.sqlite'));
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      json TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS stats_cache (
      query TEXT PRIMARY KEY,
      json TEXT NOT NULL,
      fetched_at INTEGER NOT NULL
    );
    -- Social networks (src/social/): linked accounts (tokens encrypted), OAuth logins in progress,
    -- uploaded files (in DATA_DIR/media), publications with a status per network, and daily
    -- snapshots (follower counts)
    CREATE TABLE IF NOT EXISTS social_accounts (
      network TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      name TEXT NOT NULL,
      url TEXT,
      avatar TEXT,
      secrets TEXT NOT NULL,
      expires_at INTEGER,
      extra TEXT NOT NULL DEFAULT '{}',
      needs_reconnect INTEGER NOT NULL DEFAULT 0,
      connected_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS social_oauth_states (
      state TEXT PRIMARY KEY,
      network TEXT NOT NULL,
      verifier TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS social_media (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      size INTEGER NOT NULL,
      width INTEGER,
      height INTEGER,
      duration REAL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS social_posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL DEFAULT 'post',
      title TEXT NOT NULL DEFAULT '',
      text TEXT NOT NULL,
      media_id TEXT REFERENCES social_media(id),
      cover_id TEXT REFERENCES social_media(id),
      options TEXT NOT NULL DEFAULT '{}',
      publish_at INTEGER NOT NULL,
      targets TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS social_snapshots (
      network TEXT NOT NULL,
      day TEXT NOT NULL,
      json TEXT NOT NULL,
      PRIMARY KEY (network, day)
    );
    -- The content plan (src/plan.ts): posts to come out, each with its channels. A cell row means the
    -- post is planned there; publications made in the panel are linked by social_posts.plan_id
    CREATE TABLE IF NOT EXISTS plan_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      rubric TEXT NOT NULL,
      planned_date TEXT,
      notes TEXT NOT NULL DEFAULT '',
      cancelled INTEGER NOT NULL DEFAULT 0,
      cancel_reason TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS plan_cells (
      item_id INTEGER NOT NULL REFERENCES plan_items(id) ON DELETE CASCADE,
      channel TEXT NOT NULL,
      planned_date TEXT,
      published_at INTEGER,
      url TEXT,
      views INTEGER,
      likes INTEGER,
      comments INTEGER,
      PRIMARY KEY (item_id, channel)
    );
  `);
  // Databases created before these columns existed
  addColumns(db, 'social_media', { width: 'INTEGER', height: 'INTEGER', duration: 'REAL' });
  addColumns(db, 'social_posts', {
    kind: "TEXT NOT NULL DEFAULT 'post'",
    title: "TEXT NOT NULL DEFAULT ''",
    cover_id: 'TEXT REFERENCES social_media(id)',
    options: "TEXT NOT NULL DEFAULT '{}'",
    plan_id: 'INTEGER REFERENCES plan_items(id) ON DELETE SET NULL',
  });
  // A cell's draft publication: its materials, kept until it is published from the plan
  addColumns(db, 'plan_cells', { draft: 'TEXT' });
  return db;
}

function addColumns(db: Db, table: string, columns: Record<string, string>) {
  const existing = new Set((db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name));
  for (const [name, definition] of Object.entries(columns)) {
    if (!existing.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
  }
}

export function getSetting<T>(db: Db, key: string): { value: T; updatedAt: number } | null {
  const row = db.prepare('SELECT json, updated_at FROM settings WHERE key = ?').get(key) as
    | { json: string; updated_at: number }
    | undefined;
  return row ? { value: JSON.parse(row.json) as T, updatedAt: row.updated_at } : null;
}

export function putSetting(db: Db, key: string, value: unknown) {
  db.prepare(
    'INSERT INTO settings (key, json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at'
  ).run(key, JSON.stringify(value), Date.now());
}

const BACKUPS_KEPT = 7;

/** Daily backup into DATA_DIR/backups (newest BACKUPS_KEPT kept); a consistent copy while running */
export async function backup(db: Db, dataDir: string) {
  const dir = join(dataDir, 'backups');
  mkdirSync(dir, { recursive: true });
  const day = new Date().toISOString().slice(0, 10);
  await db.backup(join(dir, `admin-${day}.sqlite`));
  const files = readdirSync(dir)
    .filter((name) => /^admin-\d{4}-\d{2}-\d{2}\.sqlite$/.test(name))
    .sort();
  for (const old of files.slice(0, Math.max(0, files.length - BACKUPS_KEPT))) rmSync(join(dir, old));
}
