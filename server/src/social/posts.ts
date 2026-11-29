import { z } from 'zod';
import type { Db } from '../db.js';
import { isConfigured, LIMITS, MediaFile, Network, NETWORK_NAMES, NETWORKS, SocialConfig, SocialError } from './common.js';
import { getMedia, MediaRecord, readMedia } from './media.js';
import { publishTelegram } from './telegram.js';
import { publishVk } from './vk.js';

/**
 * Posts for Telegram and VK: one text with at most one photo or video, published at a set time
 * (or at once) into each chosen network separately. A queue of our own: the Bot API has no
 * scheduled posts, and one queue keeps both networks in step. The scheduler (index.ts) calls
 * publishDue every minute; a network that fails doesn't stop the others, and is retried by hand.
 */

export type TargetStatus = 'scheduled' | 'publishing' | 'published' | 'failed';

export interface Target {
  status: TargetStatus;
  /** Link to the published post (null for a private Telegram channel) */
  url?: string | null;
  error?: string;
  /** When it was published or failed */
  at?: number;
}

export interface Post {
  id: number;
  text: string;
  media: MediaRecord | null;
  publishAt: number;
  targets: Partial<Record<Network, Target>>;
  createdAt: number;
}

interface Row {
  id: number;
  text: string;
  media_id: string | null;
  publish_at: number;
  targets: string;
  created_at: number;
}

export const postInput = z.object({
  text: z.string().max(LIMITS.vk.text, `Не длиннее ${LIMITS.vk.text} символов`),
  mediaId: z.string().uuid().nullable().default(null),
  networks: z.array(z.enum(NETWORKS)).min(1, 'Выберите хотя бы одну сеть'),
  /** Unix ms; null or in the past: now */
  publishAt: z.number().int().positive().nullable().default(null),
});
export type PostInput = z.infer<typeof postInput>;

function toPost(db: Db, row: Row): Post {
  return {
    id: row.id,
    text: row.text,
    media: row.media_id ? getMedia(db, row.media_id) : null,
    publishAt: row.publish_at,
    targets: JSON.parse(row.targets),
    createdAt: row.created_at,
  };
}

function getRow(db: Db, id: number): Row {
  const row = db.prepare('SELECT * FROM social_posts WHERE id = ?').get(id) as Row | undefined;
  if (!row) throw new SocialError('Пост не найден', 404);
  return row;
}

function saveTargets(db: Db, id: number, targets: Post['targets']) {
  db.prepare('UPDATE social_posts SET targets = ? WHERE id = ?').run(JSON.stringify(targets), id);
}

export function createPost(db: Db, config: SocialConfig, input: PostInput): Post {
  const networks = [...new Set(input.networks)];
  const media = input.mediaId ? getMedia(db, input.mediaId) : null;
  if (input.mediaId && !media) throw new SocialError('Файл не найден: загрузите его ещё раз', 400);
  const text = input.text.trim();
  if (!text && !media) throw new SocialError('Пустой пост: нужен текст или файл', 400);
  for (const network of networks) {
    if (!isConfigured(config, network)) throw new SocialError(`${NETWORK_NAMES[network]} не подключён`, 409);
    const limit = media ? LIMITS[network].caption : LIMITS[network].text;
    if (text.length > limit) {
      throw new SocialError(`${NETWORK_NAMES[network]}: текст длиннее ${limit} символов${media && network === 'telegram' ? ' (подпись к фото или видео)' : ''}`, 400);
    }
  }
  const now = Date.now();
  const publishAt = Math.max(now, input.publishAt ?? now);
  const targets = Object.fromEntries(networks.map((network) => [network, { status: 'scheduled' } satisfies Target]));
  const { lastInsertRowid } = db
    .prepare('INSERT INTO social_posts (text, media_id, publish_at, targets, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(text, media?.id ?? null, publishAt, JSON.stringify(targets), now);
  return toPost(db, getRow(db, Number(lastInsertRowid)));
}

/** The newest posts first (scheduled ones at their time) */
export function listPosts(db: Db, limit = 100): Post[] {
  const rows = db.prepare('SELECT * FROM social_posts ORDER BY publish_at DESC, id DESC LIMIT ?').all(limit) as Row[];
  return rows.map((row) => toPost(db, row));
}

/** Only a post nothing has been published from: a published one is removed in the network itself */
export function deletePost(db: Db, id: number) {
  const post = toPost(db, getRow(db, id));
  const done = Object.entries(post.targets).filter(([, t]) => t.status === 'published' || t.status === 'publishing');
  if (done.length) {
    throw new SocialError(`Пост уже опубликован (${done.map(([n]) => NETWORK_NAMES[n as Network]).join(', ')}): удалите его в самой сети`, 409);
  }
  db.prepare('DELETE FROM social_posts WHERE id = ?').run(id);
}

/** The networks that failed get another try, now */
export function retryPost(db: Db, id: number): Post {
  const post = toPost(db, getRow(db, id));
  const failed = Object.entries(post.targets).filter(([, t]) => t.status === 'failed');
  if (!failed.length) throw new SocialError('Повторять нечего: ошибок нет', 409);
  for (const [network] of failed) post.targets[network as Network] = { status: 'scheduled' };
  saveTargets(db, id, post.targets);
  db.prepare('UPDATE social_posts SET publish_at = ? WHERE id = ?').run(Date.now(), id);
  return toPost(db, getRow(db, id));
}

/** At startup: a publication cut off by a restart may or may not have gone out, so it is marked failed */
export function markInterrupted(db: Db) {
  const rows = db.prepare(`SELECT * FROM social_posts WHERE targets LIKE '%"publishing"%'`).all() as Row[];
  for (const row of rows) {
    const post = toPost(db, row);
    for (const target of Object.values(post.targets)) {
      if (target.status === 'publishing') Object.assign(target, { status: 'failed', error: 'Публикация прервана перезапуском сервера: проверьте сеть, прежде чем повторить', at: Date.now() });
    }
    saveTargets(db, row.id, post.targets);
  }
}

async function publishTo(network: Network, config: SocialConfig, text: string, media: MediaFile | null): Promise<string | null> {
  return network === 'telegram' ? publishTelegram(config.telegram, text, media) : publishVk(config.vk, text, media);
}

let running = false;

/** Publishes every post whose time has come, network by network; returns how many networks it tried */
export async function publishDue(db: Db, dataDir: string, config: SocialConfig, now = Date.now()): Promise<number> {
  // One run at a time: an upload may take longer than the scheduler's minute
  if (running) return 0;
  running = true;
  let tried = 0;
  try {
    const rows = db.prepare(`SELECT * FROM social_posts WHERE publish_at <= ? AND targets LIKE '%"scheduled"%' ORDER BY publish_at`).all(now) as Row[];
    for (const row of rows) {
      const post = toPost(db, row);
      let media: MediaFile | null = null;
      for (const network of NETWORKS) {
        const target = post.targets[network];
        if (target?.status !== 'scheduled') continue;
        tried++;
        post.targets[network] = { status: 'publishing' };
        saveTargets(db, post.id, post.targets);
        try {
          if (row.media_id) media ??= readMedia(db, dataDir, row.media_id);
          if (!isConfigured(config, network)) throw new SocialError(`${NETWORK_NAMES[network]} не подключён`, 503);
          const url = await publishTo(network, config, post.text, media);
          post.targets[network] = { status: 'published', url, at: Date.now() };
        } catch (err) {
          post.targets[network] = { status: 'failed', error: err instanceof Error ? err.message : String(err), at: Date.now() };
        }
        saveTargets(db, post.id, post.targets);
      }
    }
  } finally {
    running = false;
  }
  return tried;
}
