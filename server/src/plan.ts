import { z } from 'zod';
import type { Db } from './db.js';
import { getAccount } from './social/accounts.js';
import { Kind, Network, SocialSettings } from './social/common.js';
import { instagramMediaStats } from './social/instagram.js';
import { freshAccount } from './social/oauth.js';
import type { Post, Target, TargetStatus } from './social/posts.js';
import { cache, cached } from './social/stats.js';
import { tiktokVideoStats } from './social/tiktok.js';
import { vkCommunity, vkPostStats } from './social/vk.js';
import { youtubeVideoStats } from './social/youtube.js';

/**
 * The content plan: every post to come out (dev log, games, anything else), with a planned date and
 * the channels it goes to. A cell is "post × channel": planned (its deadline not passed or passed),
 * published, or not planned; a cancelled post keeps its cells, dimmed. A publication made in the
 * panel's Social tab is linked to its post (social_posts.plan_id) and publishes its cells by itself,
 * with the network's numbers; Boosty and Patreon, which have no API, are marked by hand.
 */

/** The table's columns; YouTube's videos and Shorts are different content */
export const CHANNELS = ['youtube', 'shorts', 'tiktok', 'instagram', 'vk', 'telegram', 'boosty', 'patreon'] as const;
export type Channel = (typeof CHANNELS)[number];

export const RUBRICS = ['devlog', 'game', 'animation', 'other'] as const;
export type Rubric = (typeof RUBRICS)[number];

/** Deadlines are whole days, in this time zone */
export const PLAN_TIME_ZONE = 'Europe/Moscow';

export type CellState = 'planned' | 'overdue' | 'published' | 'cancelled' | 'none';

export interface CellNumbers {
  views: number | null;
  likes: number | null;
  comments: number | null;
}

export interface PlanCell {
  channel: Channel;
  state: CellState;
  /** The cell's own date, else the post's */
  plannedDate: string | null;
  /** Set on the cell itself (another day than the post's) */
  ownDate: string | null;
  publishedAt: number | null;
  url: string | null;
  /** Published by a linked publication, or marked by hand */
  source: 'panel' | 'manual' | null;
  /** The linked publication's status there, while it isn't published */
  pending: { postId: number; status: TargetStatus; error?: string } | null;
  /** Typed in by hand (networks without statistics); the networks' own come from planStats */
  numbers: CellNumbers | null;
}

export interface PlanItem {
  id: number;
  title: string;
  rubric: Rubric;
  plannedDate: string | null;
  /** The day of the first publication */
  publishedDate: string | null;
  notes: string;
  cancelled: boolean;
  cancelReason: string;
  cells: Record<Channel, PlanCell>;
  /** Publications linked to it in the Social tab */
  postIds: number[];
  createdAt: number;
}

interface ItemRow {
  id: number;
  title: string;
  rubric: Rubric;
  planned_date: string | null;
  notes: string;
  cancelled: number;
  cancel_reason: string;
  created_at: number;
}

interface CellRow {
  item_id: number;
  channel: Channel;
  planned_date: string | null;
  published_at: number | null;
  url: string | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
}

interface LinkedRow {
  id: number;
  kind: Kind;
  plan_id: number;
  targets: string;
}

export class PlanError extends Error {
  constructor(
    message: string,
    readonly status = 400
  ) {
    super(message);
  }
}

/** The day (YYYY-MM-DD) of a moment in the plan's time zone */
export function planDay(ms: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: PLAN_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);
}

/** Noon of a day in the plan's time zone (a date marked by hand stays that day near any zone) */
export function dayNoon(day: string): number {
  const utcNoon = Date.parse(`${day}T12:00:00Z`);
  // The zone's clock at that moment, read as if it were UTC: the difference is the zone's offset
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone: PLAN_TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(utcNoon);
  const offset = Date.parse(`${planDay(utcNoon)}T${clock}:00Z`) - utcNoon;
  return utcNoon - offset;
}

/** The plan's column a network's publication fills */
export function channelOf(network: Network, kind: Kind): Channel {
  return network === 'youtube' && kind === 'short' ? 'shorts' : network;
}

/** The network behind a column, for its statistics (Boosty and Patreon have none) */
const NETWORK_OF: Partial<Record<Channel, Network>> = {
  youtube: 'youtube',
  shorts: 'youtube',
  tiktok: 'tiktok',
  instagram: 'instagram',
  vk: 'vk',
  telegram: 'telegram',
};

/** A planned cell's state on a day: overdue only after its day has passed */
export function cellState({ planned, published, cancelled, plannedDate }: { planned: boolean; published: boolean; cancelled: boolean; plannedDate: string | null }, today: string): CellState {
  if (published) return 'published';
  if (!planned) return 'none';
  if (cancelled) return 'cancelled';
  return plannedDate && plannedDate < today ? 'overdue' : 'planned';
}

/** Which of several publications to the same column speaks for it */
const RANK: Record<TargetStatus, number> = { published: 4, processing: 3, publishing: 3, scheduled: 2, failed: 1 };

interface Linked {
  postId: number;
  target: Target;
}

function linkedTargets(db: Db): Map<number, Map<Channel, Linked>> {
  const rows = db.prepare('SELECT id, kind, plan_id, targets FROM social_posts WHERE plan_id IS NOT NULL ORDER BY id').all() as LinkedRow[];
  const byItem = new Map<number, Map<Channel, Linked>>();
  for (const row of rows) {
    const cells = byItem.get(row.plan_id) ?? new Map<Channel, Linked>();
    byItem.set(row.plan_id, cells);
    for (const [network, target] of Object.entries(JSON.parse(row.targets) as Post['targets'])) {
      if (!target) continue;
      const channel = channelOf(network as Network, row.kind);
      const current = cells.get(channel);
      if (!current || RANK[target.status] >= RANK[current.target.status]) cells.set(channel, { postId: row.id, target });
    }
  }
  return byItem;
}

function postIdsOf(db: Db): Map<number, number[]> {
  const rows = db.prepare('SELECT id, plan_id FROM social_posts WHERE plan_id IS NOT NULL ORDER BY id').all() as { id: number; plan_id: number }[];
  const map = new Map<number, number[]>();
  for (const row of rows) map.set(row.plan_id, [...(map.get(row.plan_id) ?? []), row.id]);
  return map;
}

function toItem(row: ItemRow, cellRows: CellRow[], linked: Map<Channel, Linked> | undefined, postIds: number[], today: string): PlanItem {
  const own = new Map(cellRows.map((c) => [c.channel, c]));
  const cells = {} as Record<Channel, PlanCell>;
  let first: number | null = null;
  for (const channel of CHANNELS) {
    const cell = own.get(channel);
    const link = linked?.get(channel);
    const auto = link?.target.status === 'published' ? link.target : null;
    const publishedAt = auto ? (auto.at ?? null) : (cell?.published_at ?? null);
    const published = !!auto || cell?.published_at != null;
    const plannedDate = cell?.planned_date ?? row.planned_date;
    if (published && publishedAt != null && (first === null || publishedAt < first)) first = publishedAt;
    const numbers = cell && (cell.views != null || cell.likes != null || cell.comments != null) ? { views: cell.views, likes: cell.likes, comments: cell.comments } : null;
    cells[channel] = {
      channel,
      state: cellState({ planned: !!cell || !!link, published, cancelled: !!row.cancelled, plannedDate }, today),
      plannedDate,
      ownDate: cell?.planned_date ?? null,
      publishedAt,
      url: auto ? (auto.url ?? null) : (cell?.url ?? null),
      source: auto ? 'panel' : published ? 'manual' : null,
      pending: link && !auto ? { postId: link.postId, status: link.target.status, error: link.target.error } : null,
      numbers,
    };
  }
  return {
    id: row.id,
    title: row.title,
    rubric: row.rubric,
    plannedDate: row.planned_date,
    publishedDate: first === null ? null : planDay(first),
    notes: row.notes,
    cancelled: !!row.cancelled,
    cancelReason: row.cancel_reason,
    cells,
    postIds,
    createdAt: row.created_at,
  };
}

/** Every post of the plan: the latest planned first, undated ideas on top */
export function listPlan(db: Db, now = Date.now()): PlanItem[] {
  const today = planDay(now);
  const rows = db.prepare('SELECT * FROM plan_items ORDER BY planned_date IS NOT NULL, planned_date DESC, id DESC').all() as ItemRow[];
  const cells = db.prepare('SELECT * FROM plan_cells').all() as CellRow[];
  const linked = linkedTargets(db);
  const postIds = postIdsOf(db);
  return rows.map((row) =>
    toItem(
      row,
      cells.filter((c) => c.item_id === row.id),
      linked.get(row.id),
      postIds.get(row.id) ?? [],
      today
    )
  );
}

export function getPlanItem(db: Db, id: number, now = Date.now()): PlanItem {
  const row = db.prepare('SELECT * FROM plan_items WHERE id = ?').get(id) as ItemRow | undefined;
  if (!row) throw new PlanError('Пост не найден', 404);
  const cells = db.prepare('SELECT * FROM plan_cells WHERE item_id = ?').all(id) as CellRow[];
  return toItem(row, cells, linkedTargets(db).get(id), postIdsOf(db).get(id) ?? [], planDay(now));
}

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата в виде ГГГГ-ММ-ДД')
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), 'Нет такой даты');

export const itemInput = z.object({
  title: z.string().trim().min(1, 'Нужно название').max(200, 'Название не длиннее 200 символов'),
  rubric: z.enum(RUBRICS),
  plannedDate: day.nullable().default(null),
  notes: z.string().max(5000).default(''),
  cancelled: z.boolean().default(false),
  cancelReason: z.string().trim().max(500).default(''),
  /** The channels it is planned for (a new post) */
  channels: z.array(z.enum(CHANNELS)).default([]),
});

export function createPlanItem(db: Db, raw: unknown): PlanItem {
  const input = itemInput.parse(raw);
  const { lastInsertRowid } = db
    .prepare('INSERT INTO plan_items (title, rubric, planned_date, notes, cancelled, cancel_reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(input.title, input.rubric, input.plannedDate, input.notes, input.cancelled ? 1 : 0, input.cancelled ? input.cancelReason : '', Date.now());
  const id = Number(lastInsertRowid);
  const insert = db.prepare('INSERT INTO plan_cells (item_id, channel) VALUES (?, ?)');
  for (const channel of new Set(input.channels)) insert.run(id, channel);
  return getPlanItem(db, id);
}

/** Changes the post's own fields; absent ones stay (channels are changed cell by cell) */
export function updatePlanItem(db: Db, id: number, raw: unknown): PlanItem {
  const current = getPlanItem(db, id);
  const input = itemInput.omit({ channels: true }).partial().parse(raw);
  const next = { ...current, ...Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)) };
  db.prepare('UPDATE plan_items SET title = ?, rubric = ?, planned_date = ?, notes = ?, cancelled = ?, cancel_reason = ? WHERE id = ?').run(
    next.title,
    next.rubric,
    next.plannedDate,
    next.notes,
    next.cancelled ? 1 : 0,
    next.cancelled ? next.cancelReason : '',
    id
  );
  return getPlanItem(db, id);
}

/** Removes a post from the plan; its publications stay in the Social tab, unlinked */
export function deletePlanItem(db: Db, id: number) {
  getPlanItem(db, id);
  db.prepare('DELETE FROM plan_items WHERE id = ?').run(id);
}

const count = z.number().int().min(0).nullable();

export const cellInput = z.object({
  /** false: not planned there (a cell published by a publication can't be taken off) */
  planned: z.boolean(),
  /** Another day than the post's; null: the post's */
  plannedDate: day.nullable().default(null),
  /** Marked published by hand on this day; null: not published */
  publishedDate: day.nullable().default(null),
  url: z
    .string()
    .trim()
    .max(500)
    .refine((v) => !v || /^https?:\/\//.test(v), 'Ссылка начинается с http:// или https://')
    .default(''),
  views: count.default(null),
  likes: count.default(null),
  comments: count.default(null),
});

export function updatePlanCell(db: Db, id: number, channel: Channel, raw: unknown): PlanItem {
  const item = getPlanItem(db, id);
  const input = cellInput.parse(raw);
  const cell = item.cells[channel];
  if (!input.planned) {
    if (cell.source === 'panel' || cell.pending) throw new PlanError('Здесь есть публикация из вкладки «Соцсети»: уберите её там', 409);
    db.prepare('DELETE FROM plan_cells WHERE item_id = ? AND channel = ?').run(id, channel);
    return getPlanItem(db, id);
  }
  // A date equal to the post's isn't the cell's own: it follows the post when that moves
  const own = input.plannedDate && input.plannedDate !== item.plannedDate ? input.plannedDate : null;
  db.prepare(
    `INSERT INTO plan_cells (item_id, channel, planned_date, published_at, url, views, likes, comments) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(item_id, channel) DO UPDATE SET planned_date = excluded.planned_date, published_at = excluded.published_at,
       url = excluded.url, views = excluded.views, likes = excluded.likes, comments = excluded.comments`
  ).run(id, channel, own, input.publishedDate ? dayNoon(input.publishedDate) : null, input.url || null, input.views, input.likes, input.comments);
  return getPlanItem(db, id);
}

export interface PlanStats {
  /** `${itemId}:${channel}` → the network's numbers of the publication there */
  cells: Record<string, CellNumbers>;
  /** Networks that didn't answer */
  errors: string[];
  fetchedAt: number;
}

const CACHE_KEY = 'plan';

/** The networks' numbers of every publication of the plan made in the panel (cached like the other statistics) */
export async function planStats(db: Db, settings: SocialSettings, refresh = false): Promise<PlanStats> {
  const hit = cached<PlanStats>(db, CACHE_KEY, refresh);
  if (hit) return hit;
  const wanted = new Map<Network, { key: string; id: string }[]>();
  for (const [itemId, linked] of linkedTargets(db)) {
    for (const [channel, { target }] of linked) {
      const network = NETWORK_OF[channel];
      // Telegram's Bot API gives no numbers of a message
      if (!network || network === 'telegram' || target.status !== 'published' || !target.externalId) continue;
      wanted.set(network, [...(wanted.get(network) ?? []), { key: `${itemId}:${channel}`, id: target.externalId }]);
    }
  }
  const cells: PlanStats['cells'] = {};
  const errors: string[] = [];
  for (const [network, list] of wanted) {
    const account = getAccount(db, settings, network);
    if (!account || account.needsReconnect) continue;
    try {
      const fresh = await freshAccount(db, settings, network);
      const ids = [...new Set(list.map((p) => p.id))];
      const numbers = new Map<string, CellNumbers>();
      if (network === 'youtube') for (const v of await youtubeVideoStats(fresh.tokens.access, ids)) numbers.set(v.id, v);
      if (network === 'tiktok') for (const v of await tiktokVideoStats(fresh.tokens.access, ids)) numbers.set(v.id, v);
      if (network === 'instagram') for (const m of await instagramMediaStats(fresh.tokens.access, ids)) numbers.set(m.id, { views: null, likes: m.likes, comments: m.comments });
      if (network === 'vk') for (const p of await vkPostStats(vkCommunity(fresh), ids)) numbers.set(p.id, p);
      for (const { key, id } of list) {
        const n = numbers.get(id);
        if (n) cells[key] = { views: n.views, likes: n.likes, comments: n.comments };
      }
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }
  const stats = { cells, errors, fetchedAt: Date.now() };
  cache(db, CACHE_KEY, stats);
  return stats;
}
