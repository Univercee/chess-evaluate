import { z } from 'zod';
import type { Db } from '../db.js';
import { getAccount } from './accounts.js';
import type { Adapter, PostOptions, Publication } from './adapter.js';
import { withTitle } from './adapter.js';
import {
  isVideo,
  Kind,
  KIND_NAMES,
  KIND_NETWORKS,
  KINDS,
  LIMITS,
  Network,
  NETWORK_NAMES,
  NETWORKS,
  SocialError,
  SocialSettings,
  TELEGRAM_MAX_BYTES,
  TITLE_MAX,
} from './common.js';
import { instagramAdapter } from './instagram.js';
import { getMedia, MediaRecord, storedFile } from './media.js';
import { freshAccount } from './oauth.js';
import { telegramAdapter } from './telegram.js';
import { tiktokAdapter } from './tiktok.js';
import { vkAdapter } from './vk.js';
import { youtubeAdapter } from './youtube.js';

/**
 * Publications of three kinds (video, short video, post), each into the networks that take it, now
 * or at a set time. A queue of our own: the scheduler (index.ts) calls publishDue every minute. Each
 * network has its own status; one that fails doesn't stop the others and is retried by hand.
 * TikTok and Instagram finish on their side, so their publication stays "processing" until a later
 * run's check sees it done.
 */
export const ADAPTERS: Record<Network, Adapter> = {
  youtube: youtubeAdapter,
  tiktok: tiktokAdapter,
  instagram: instagramAdapter,
  telegram: telegramAdapter,
  vk: vkAdapter,
};

export type TargetStatus = 'scheduled' | 'publishing' | 'processing' | 'published' | 'failed';

export interface Target {
  status: TargetStatus;
  /** Link to the published post (null for a private Telegram channel or a private TikTok) */
  url?: string | null;
  error?: string;
  /** Published, but not quite as asked (a private TikTok, a YouTube cover that didn't take) */
  warning?: string;
  /** When it was published or failed */
  at?: number;
  /** The network's id of the publication in progress (TikTok publish_id, Instagram container) */
  ref?: string;
  /** When processing started */
  since?: number;
  /** The network's id of the published post (for statistics) */
  externalId?: string;
}

export interface Post {
  id: number;
  kind: Kind;
  title: string;
  text: string;
  media: MediaRecord | null;
  cover: MediaRecord | null;
  options: PostOptions;
  publishAt: number;
  targets: Partial<Record<Network, Target>>;
  /** The content plan's post it belongs to (src/plan.ts) */
  planId: number | null;
  createdAt: number;
}

interface Row {
  id: number;
  kind: Kind;
  title: string;
  text: string;
  media_id: string | null;
  cover_id: string | null;
  options: string;
  publish_at: number;
  targets: string;
  plan_id: number | null;
  created_at: number;
}

/** A processing publication that hasn't finished in this long has failed */
export const PROCESSING_TIMEOUT_MS = 2 * 60 * 60 * 1000;

export const postOptions = z
  .object({
    youtubePrivacy: z.enum(['public', 'unlisted', 'private']).optional(),
    tiktokPrivacy: z.string().max(40).optional(),
    tiktokComments: z.boolean().optional(),
    tiktokDuet: z.boolean().optional(),
    tiktokStitch: z.boolean().optional(),
    tiktokBrandOrganic: z.boolean().optional(),
    tiktokBrandContent: z.boolean().optional(),
  })
  .default({});

export const postInput = z.object({
  kind: z.enum(KINDS),
  title: z.string().trim().max(TITLE_MAX, `Название не длиннее ${TITLE_MAX} символов`).default(''),
  text: z.string().max(LIMITS.vk.text, `Не длиннее ${LIMITS.vk.text} символов`).default(''),
  mediaId: z.string().uuid().nullable().default(null),
  coverId: z.string().uuid().nullable().default(null),
  networks: z.array(z.enum(NETWORKS)).min(1, 'Выберите хотя бы одну сеть'),
  options: postOptions,
  /** Unix ms; null or in the past: now */
  publishAt: z.number().int().positive().nullable().default(null),
  /** The content plan's post (src/plan.ts) */
  planId: z.number().int().positive().nullable().default(null),
});
export type PostInput = z.input<typeof postInput>;

function toPost(db: Db, row: Row): Post {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    text: row.text,
    media: row.media_id ? getMedia(db, row.media_id) : null,
    cover: row.cover_id ? getMedia(db, row.cover_id) : null,
    options: JSON.parse(row.options) as PostOptions,
    publishAt: row.publish_at,
    targets: JSON.parse(row.targets),
    planId: row.plan_id ?? null,
    createdAt: row.created_at,
  };
}

function getRow(db: Db, id: number): Row {
  const row = db.prepare('SELECT * FROM social_posts WHERE id = ?').get(id) as Row | undefined;
  if (!row) throw new SocialError('Публикация не найдена', 404);
  return row;
}

function saveTargets(db: Db, id: number, targets: Post['targets']) {
  db.prepare('UPDATE social_posts SET targets = ? WHERE id = ?').run(JSON.stringify(targets), id);
}

const fail = (message: string, status = 400) => new SocialError(message, status);

/** Everything that can be checked before the time comes, so a scheduled publication doesn't fail later */
function validate(db: Db, settings: SocialSettings, input: z.output<typeof postInput>, networks: Network[], media: MediaRecord | null, cover: MediaRecord | null) {
  const { kind, title, text } = input;
  for (const network of networks) {
    if (!KIND_NETWORKS[kind].includes(network)) throw fail(`${NETWORK_NAMES[network]} не принимает «${KIND_NAMES[kind]}»`);
    const account = getAccount(db, settings, network);
    if (!account) throw fail(`${NETWORK_NAMES[network]} не подключён`, 409);
    if (account.needsReconnect) throw fail(`${NETWORK_NAMES[network]}: подключите аккаунт заново`, 409);
    // The community's key can't upload a video (src/social/vk.ts)
    if (network === 'vk' && account.extra.mode === 'group' && kind !== 'post') {
      throw fail('ВКонтакте подключён ключом сообщества: видео публикуется только с токеном администратора');
    }
  }
  if (kind === 'post') {
    if (media && isVideo(media.type)) throw fail('К посту прикрепляется фото; видео публикуйте как «Видео» или «Короткое видео»');
    if (!media && !text) throw fail('Пустой пост: нужен текст или фото');
    if (networks.includes('instagram') && !media) throw fail('Instagram: к посту нужно фото');
    if (networks.includes('instagram') && media && media.type !== 'image/jpeg') throw fail('Instagram: фото в ленту — только JPEG');
  } else {
    if (!media || !isVideo(media.type)) throw fail(`${KIND_NAMES[kind]}: нужен видеофайл`);
    if (networks.includes('youtube') && !title) throw fail('YouTube: нужно название');
    if (networks.includes('tiktok') && !input.options.tiktokPrivacy) throw fail('TikTok: выберите, кто увидит видео');
    if (networks.includes('tiktok') && input.options.tiktokBrandContent && input.options.tiktokPrivacy === 'SELF_ONLY') {
      throw fail('TikTok: брендированный контент нельзя опубликовать с видимостью «Только я»');
    }
  }
  // A video's cover goes to YouTube and Telegram; a short's only to Instagram Reels (cover_url)
  if (cover && (kind === 'post' || isVideo(cover.type))) throw fail('Обложка — это фото, и только для «Видео» или «Короткого видео»');
  if (cover && kind === 'short' && !networks.includes('instagram')) throw fail('Обложка короткого видео — только для Instagram Reels');
  if (cover && kind === 'short' && cover.type !== 'image/jpeg') throw fail('Instagram: обложка Reels — только JPEG');
  if (networks.includes('telegram') && media && media.size > TELEGRAM_MAX_BYTES) {
    throw fail('Telegram: бот может отправить файл не больше 50 МБ; уберите Telegram или сожмите файл');
  }
  for (const network of networks) {
    // YouTube has its own title field; the others put the title above the text
    const sent = network === 'youtube' ? text : withTitle({ title: kind === 'post' ? '' : title, text });
    const limit = media ? LIMITS[network].caption : LIMITS[network].text;
    if (sent.length > limit) {
      throw fail(`${NETWORK_NAMES[network]}: текст длиннее ${limit} символов${media && network === 'telegram' ? ' (подпись к файлу, вместе с названием)' : ''}`);
    }
  }
}

export function createPost(db: Db, settings: SocialSettings, raw: PostInput): Post {
  const input = postInput.parse(raw);
  const networks = [...new Set(input.networks)];
  const media = input.mediaId ? getMedia(db, input.mediaId) : null;
  if (input.mediaId && !media) throw fail('Файл не найден: загрузите его ещё раз');
  const cover = input.coverId ? getMedia(db, input.coverId) : null;
  if (input.coverId && !cover) throw fail('Обложка не найдена: загрузите её ещё раз');
  const text = input.text.trim();
  const title = input.kind === 'post' ? '' : input.title;
  validate(db, settings, { ...input, text, title }, networks, media, cover);
  if (input.planId && !db.prepare('SELECT 1 FROM plan_items WHERE id = ?').get(input.planId)) throw fail('Пост из плана не найден');
  const now = Date.now();
  const publishAt = Math.max(now, input.publishAt ?? now);
  const targets = Object.fromEntries(networks.map((network) => [network, { status: 'scheduled' } satisfies Target]));
  const { lastInsertRowid } = db
    .prepare('INSERT INTO social_posts (kind, title, text, media_id, cover_id, options, publish_at, targets, plan_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(input.kind, title, text, media?.id ?? null, input.kind === 'post' ? null : (cover?.id ?? null), JSON.stringify(input.options), publishAt, JSON.stringify(targets), input.planId, now);
  return toPost(db, getRow(db, Number(lastInsertRowid)));
}

/** The newest first (scheduled ones at their time) */
export function listPosts(db: Db, limit = 100): Post[] {
  const rows = db.prepare('SELECT * FROM social_posts ORDER BY publish_at DESC, id DESC LIMIT ?').all(limit) as Row[];
  return rows.map((row) => toPost(db, row));
}

/** Only a publication nothing has gone out from: a published one is removed in the network itself */
export function deletePost(db: Db, id: number) {
  const post = toPost(db, getRow(db, id));
  const started = Object.entries(post.targets).filter(([, t]) => t.status !== 'scheduled' && t.status !== 'failed');
  if (started.length) {
    throw fail(`Уже опубликовано или публикуется (${started.map(([n]) => NETWORK_NAMES[n as Network]).join(', ')}): удалите в самой сети`, 409);
  }
  db.prepare('DELETE FROM social_posts WHERE id = ?').run(id);
}

/** The networks that failed get another try, now */
export function retryPost(db: Db, id: number): Post {
  const post = toPost(db, getRow(db, id));
  const failed = Object.entries(post.targets).filter(([, t]) => t.status === 'failed');
  if (!failed.length) throw fail('Повторять нечего: ошибок нет', 409);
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
      if (target.status === 'publishing') {
        Object.assign(target, { status: 'failed', error: 'Публикация прервана перезапуском сервера: проверьте сеть, прежде чем повторить', at: Date.now() });
      }
    }
    saveTargets(db, row.id, post.targets);
  }
}

function publication(db: Db, settings: SocialSettings, row: Row): Publication {
  return {
    kind: row.kind,
    title: row.title,
    text: row.text,
    media: row.media_id ? storedFile(db, settings.dataDir, row.media_id) : null,
    cover: row.cover_id ? storedFile(db, settings.dataDir, row.cover_id) : null,
    options: JSON.parse(row.options) as PostOptions,
  };
}

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

let running: Promise<number> | null = null;

/** Resolves when the run in progress (if any) has finished */
export const idle = async () => {
  await running;
};

/**
 * Publishes every publication whose time has come, network by network, then checks the ones the
 * networks are still processing; returns how many network steps it took.
 */
export async function publishDue(db: Db, settings: SocialSettings, now = Date.now()): Promise<number> {
  // One run at a time: an upload may take longer than the scheduler's minute
  if (running) return 0;
  running = run(db, settings, now);
  try {
    return await running;
  } finally {
    running = null;
  }
}

async function run(db: Db, settings: SocialSettings, now: number): Promise<number> {
  let steps = 0;
  const due = db.prepare(`SELECT * FROM social_posts WHERE publish_at <= ? AND targets LIKE '%"scheduled"%' ORDER BY publish_at`).all(now) as Row[];
  for (const row of due) {
    const post = toPost(db, row);
    for (const network of NETWORKS) {
      if (post.targets[network]?.status !== 'scheduled') continue;
      steps++;
      post.targets[network] = { status: 'publishing' };
      saveTargets(db, post.id, post.targets);
      try {
        const account = await freshAccount(db, settings, network);
        const result = await ADAPTERS[network].publish({ db, settings, account, publication: publication(db, settings, row) });
        post.targets[network] =
          result.status === 'published'
            ? { status: 'published', url: result.url, externalId: result.externalId, warning: result.warning, at: Date.now() }
            : { status: 'processing', ref: result.ref, warning: result.warning, since: Date.now() };
      } catch (err) {
        post.targets[network] = { status: 'failed', error: errorText(err), at: Date.now() };
      }
      saveTargets(db, post.id, post.targets);
    }
  }

  const processing = db.prepare(`SELECT * FROM social_posts WHERE targets LIKE '%"processing"%'`).all() as Row[];
  for (const row of processing) {
    const post = toPost(db, row);
    for (const network of NETWORKS) {
      const target = post.targets[network];
      if (target?.status !== 'processing' || !target.ref) continue;
      steps++;
      const adapter = ADAPTERS[network];
      try {
        if (now - (target.since ?? now) > PROCESSING_TIMEOUT_MS || !adapter.check) {
          post.targets[network] = { status: 'failed', error: `${NETWORK_NAMES[network]}: публикация не завершилась за 2 часа, проверьте в самой сети`, at: Date.now() };
        } else {
          const account = await freshAccount(db, settings, network);
          const result = await adapter.check({ db, settings, account, publication: publication(db, settings, row) }, target.ref);
          if (result.status === 'published') {
            post.targets[network] = { status: 'published', url: result.url, externalId: result.externalId, warning: target.warning, at: Date.now() };
          } else if (result.status === 'failed') {
            post.targets[network] = { status: 'failed', error: result.error, at: Date.now() };
          }
        }
      } catch (err) {
        // A check that couldn't reach the network is tried again next minute, until the timeout
        target.error = errorText(err);
      }
      saveTargets(db, post.id, post.targets);
    }
  }
  return steps;
}

/** Ids of what was published to a network, newest first (for its statistics) */
export function publishedIds(db: Db, network: Network, limit = 20): { id: string; postId: number; title: string; text: string; url: string | null; at: number }[] {
  const rows = db.prepare(`SELECT * FROM social_posts WHERE targets LIKE '%"published"%' ORDER BY publish_at DESC LIMIT 200`).all() as Row[];
  const result = [];
  for (const row of rows) {
    const target = (JSON.parse(row.targets) as Post['targets'])[network];
    if (target?.status === 'published' && target.externalId) {
      result.push({ id: target.externalId, postId: row.id, title: row.title, text: row.text, url: target.url ?? null, at: target.at ?? row.publish_at });
      if (result.length >= limit) break;
    }
  }
  return result;
}
