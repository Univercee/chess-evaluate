import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from '../db.js';
import { MediaFile, SocialError } from './common.js';

/**
 * Files for posts and avatars, uploaded from the admin panel: kept in DATA_DIR/media under a random
 * id until they are published, then removed after KEEP_DAYS (housekeeping). The upload's body is
 * the file itself, its Content-Type one of MEDIA_TYPES.
 */
export const MEDIA_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
};
/** The Bot API's limit for uploads (videos); VK takes more */
export const MAX_MEDIA_BYTES = 50 * 1024 * 1024;
const KEEP_DAYS = 30;

export interface MediaRecord {
  id: string;
  name: string;
  type: string;
  size: number;
}

const dir = (dataDir: string) => join(dataDir, 'media');
const path = (dataDir: string, record: { id: string; type: string }) => join(dir(dataDir), `${record.id}.${MEDIA_TYPES[record.type]}`);

export function saveMedia(db: Db, dataDir: string, bytes: Buffer, type: string, name: string): MediaRecord {
  if (!MEDIA_TYPES[type]) throw new SocialError('Поддерживаются только JPEG, PNG, WebP, MP4 и WebM', 415);
  if (bytes.length === 0) throw new SocialError('Пустой файл', 400);
  if (bytes.length > MAX_MEDIA_BYTES) throw new SocialError('Файл больше 50 МБ', 413);
  // The name only labels the file in the panel and in the upload to the network
  const record = { id: randomUUID(), name: name.replace(/[^\p{L}\p{N}._ -]/gu, '').slice(0, 120) || `file.${MEDIA_TYPES[type]}`, type, size: bytes.length };
  mkdirSync(dir(dataDir), { recursive: true });
  writeFileSync(path(dataDir, record), bytes);
  db.prepare('INSERT INTO social_media (id, name, type, size, created_at) VALUES (?, ?, ?, ?, ?)').run(record.id, record.name, type, record.size, Date.now());
  return record;
}

export function getMedia(db: Db, id: string): MediaRecord | null {
  return (db.prepare('SELECT id, name, type, size FROM social_media WHERE id = ?').get(id) as MediaRecord | undefined) ?? null;
}

export function readMedia(db: Db, dataDir: string, id: string): MediaFile {
  const record = getMedia(db, id);
  if (!record) throw new SocialError('Файл не найден', 404);
  return { bytes: readFileSync(path(dataDir, record)), type: record.type, name: record.name };
}

/** Housekeeping: files older than KEEP_DAYS that no unpublished post still needs */
export function purgeOldMedia(db: Db, dataDir: string) {
  const before = Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000;
  const old = db
    .prepare(
      `SELECT id, type FROM social_media m WHERE created_at < ? AND NOT EXISTS (
         SELECT 1 FROM social_posts p WHERE p.media_id = m.id AND (p.targets LIKE '%"scheduled"%' OR p.targets LIKE '%"failed"%'))`
    )
    .all(before) as { id: string; type: string }[];
  for (const record of old) {
    rmSync(path(dataDir, record), { force: true });
    db.prepare('UPDATE social_posts SET media_id = NULL WHERE media_id = ?').run(record.id);
    db.prepare('DELETE FROM social_media WHERE id = ?').run(record.id);
  }
}
