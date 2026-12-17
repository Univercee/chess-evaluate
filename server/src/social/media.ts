import { randomUUID } from 'node:crypto';
import { createWriteStream, mkdirSync, openAsBlob, renameSync, rmSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Readable } from 'node:stream';
import type { Db } from '../db.js';
import { isVideo, SocialError, StoredFile } from './common.js';
import { sign, verify } from './crypto.js';

/**
 * Files for publications and avatars, uploaded from the admin panel: streamed to DATA_DIR/media
 * under a random id (a video can be large, so it never sits in memory), sent to the networks from
 * there, and removed after KEEP_DAYS (housekeeping). The upload's body is the file itself, its
 * Content-Type one of MEDIA_TYPES; the panel adds what it measured of a video (size, duration).
 */
export const MEDIA_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 1024 * 1024 * 1024;
const KEEP_DAYS = 30;
/** How long a public media link (for Instagram) works */
const PUBLIC_LINK_MS = 60 * 60 * 1000;

export interface MediaRecord {
  id: string;
  name: string;
  type: string;
  size: number;
  width: number | null;
  height: number | null;
  duration: number | null;
}

export interface MediaMeta {
  width?: number;
  height?: number;
  duration?: number;
}

const dir = (dataDir: string) => join(dataDir, 'media');
const filePath = (dataDir: string, record: { id: string; type: string }) => join(dir(dataDir), `${record.id}.${MEDIA_TYPES[record.type] ?? 'bin'}`);
const mb = (bytes: number) => `${Math.round(bytes / 1024 / 1024)} МБ`;

/** Writes the upload to disk, counting as it goes: a file over the limit is cut off and removed */
export async function saveMediaStream(db: Db, dataDir: string, body: Readable, type: string, name: string, meta: MediaMeta = {}, maxBytes?: number): Promise<MediaRecord> {
  if (!MEDIA_TYPES[type]) {
    body.resume();
    throw new SocialError('Поддерживаются только JPEG, PNG, WebP, MP4, WebM и MOV', 415);
  }
  const limit = maxBytes ?? (isVideo(type) ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES);
  const id = randomUUID();
  mkdirSync(dir(dataDir), { recursive: true });
  const final = filePath(dataDir, { id, type });
  const partial = `${final}.part`;
  let size = 0;
  // Past the limit the rest is read and dropped, not written: cutting the request off would leave
  // the browser without the answer
  const counter = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      size += chunk.length;
      done(null, size > limit ? undefined : chunk);
    },
  });
  try {
    await pipeline(body, counter, createWriteStream(partial));
  } catch {
    rmSync(partial, { force: true });
    throw new SocialError('Загрузка файла прервалась', 400);
  }
  if (size > limit) {
    rmSync(partial, { force: true });
    throw new SocialError(`Файл больше ${mb(limit)}`, 413);
  }
  if (size === 0) {
    rmSync(partial, { force: true });
    throw new SocialError('Пустой файл', 400);
  }
  renameSync(partial, final);
  const positive = (n: number | undefined) => (n && Number.isFinite(n) && n > 0 ? n : null);
  const record: MediaRecord = {
    id,
    // The name only labels the file in the panel and in the upload to the network
    name: name.replace(/[^\p{L}\p{N}._ -]/gu, '').slice(0, 120) || `file.${MEDIA_TYPES[type]}`,
    type,
    size,
    width: positive(meta.width) && Math.round(meta.width!),
    height: positive(meta.height) && Math.round(meta.height!),
    duration: positive(meta.duration),
  };
  db.prepare('INSERT INTO social_media (id, name, type, size, width, height, duration, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
    record.id,
    record.name,
    type,
    size,
    record.width,
    record.height,
    record.duration,
    Date.now()
  );
  return record;
}

export function getMedia(db: Db, id: string): MediaRecord | null {
  return (db.prepare('SELECT id, name, type, size, width, height, duration FROM social_media WHERE id = ?').get(id) as MediaRecord | undefined) ?? null;
}

export function storedFile(db: Db, dataDir: string, id: string): StoredFile {
  const record = getMedia(db, id);
  if (!record) throw new SocialError('Файл не найден: загрузите его ещё раз', 404);
  return { ...record, path: filePath(dataDir, record) };
}

/** The whole file as a Blob backed by the disk, for multipart uploads */
export const fileBlob = (file: StoredFile) => openAsBlob(file.path, { type: file.type });

/** Bytes [start, end) of the file, for chunked uploads */
export async function readRange(file: StoredFile, start: number, end: number): Promise<Buffer> {
  const handle = await open(file.path, 'r');
  try {
    const buffer = Buffer.alloc(end - start);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, start);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

/**
 * A link Instagram downloads the file from: the public route with an expiry and a signature
 * (/api/social/public-media/…), so nothing else on the server is reachable through it.
 */
export function publicMediaUrl(publicUrl: string, secret: string, file: { id: string; type: string }, now = Date.now()): string {
  const exp = now + PUBLIC_LINK_MS;
  const ext = MEDIA_TYPES[file.type] ?? 'bin';
  return `${publicUrl}/api/social/public-media/${file.id}.${ext}?exp=${exp}&sig=${sign(`${file.id}:${exp}`, secret)}`;
}

export function checkPublicLink(id: string, exp: number, sig: string, secret: string, now = Date.now()): boolean {
  return !!secret && exp > now && verify(`${id}:${exp}`, sig, secret);
}

/** Housekeeping: files older than KEEP_DAYS that no unfinished publication or plan draft still needs */
export function purgeOldMedia(db: Db, dataDir: string) {
  const before = Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000;
  const old = db
    .prepare(
      `SELECT id, type FROM social_media m WHERE created_at < ? AND NOT EXISTS (
         SELECT 1 FROM social_posts p WHERE (p.media_id = m.id OR p.cover_id = m.id)
           AND (p.targets LIKE '%"scheduled"%' OR p.targets LIKE '%"failed"%' OR p.targets LIKE '%"processing"%'))
       AND NOT EXISTS (SELECT 1 FROM plan_cells c WHERE c.draft LIKE '%' || m.id || '%')`
    )
    .all(before) as { id: string; type: string }[];
  for (const record of old) {
    rmSync(filePath(dataDir, record), { force: true });
    db.prepare('UPDATE social_posts SET media_id = NULL WHERE media_id = ?').run(record.id);
    db.prepare('UPDATE social_posts SET cover_id = NULL WHERE cover_id = ?').run(record.id);
    db.prepare('DELETE FROM social_media WHERE id = ?').run(record.id);
  }
}
