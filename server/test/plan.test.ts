import { afterEach, describe, expect, it, vi } from 'vitest';
import { socialBase } from '../src/app.js';
import { cellState, channelOf, dayNoon, planDay, type PlanItem } from '../src/plan.js';
import { saveAccount } from '../src/social/accounts.js';
import { purgeOldMedia } from '../src/social/media.js';
import { idle } from '../src/social/posts.js';
import { resolveSettings } from '../src/social/settings.js';
import { fakeFetch, login, makeApp } from './helpers.js';

const TG = 'https://api.telegram.org/bot123:ABC';
const VK = 'https://api.vk.com/method';
const DAY = 24 * 60 * 60 * 1000;

afterEach(() => vi.unstubAllGlobals());

async function setup() {
  const made = await makeApp();
  const cookie = await login(made.app);
  const call = async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) =>
    made.app.inject({ method, url, headers: { cookie }, payload });
  return { ...made, cookie, call };
}

describe('plan: rules', () => {
  it('a planned cell is overdue only once its day has passed', () => {
    const base = { planned: true, published: false, cancelled: false };
    expect(cellState({ ...base, plannedDate: '2026-12-17' }, '2026-12-17')).toBe('planned');
    expect(cellState({ ...base, plannedDate: '2026-12-16' }, '2026-12-17')).toBe('overdue');
    expect(cellState({ ...base, plannedDate: null }, '2026-12-17')).toBe('planned');
    expect(cellState({ ...base, plannedDate: '2026-12-01', cancelled: true }, '2026-12-17')).toBe('cancelled');
    expect(cellState({ ...base, plannedDate: '2026-12-01', published: true }, '2026-12-17')).toBe('published');
    expect(cellState({ ...base, planned: false, plannedDate: '2026-12-01' }, '2026-12-17')).toBe('none');
  });

  it('days are Moscow days', () => {
    // 22:30 UTC on the 16th is already the 17th in Moscow (UTC+3)
    expect(planDay(Date.parse('2026-12-16T22:30:00Z'))).toBe('2026-12-17');
    expect(planDay(Date.parse('2026-12-16T20:30:00Z'))).toBe('2026-12-16');
    expect(new Date(dayNoon('2026-12-17')).toISOString()).toBe('2026-12-17T09:00:00.000Z');
  });

  it('YouTube Shorts have their own column', () => {
    expect(channelOf('youtube', 'short')).toBe('shorts');
    expect(channelOf('youtube', 'video')).toBe('youtube');
    expect(channelOf('vk', 'short')).toBe('vk');
  });
});

describe('plan: API', () => {
  it('needs a session', async () => {
    const { app, close } = await makeApp();
    expect((await app.inject({ method: 'GET', url: '/api/admin/plan' })).statusCode).toBe(401);
    await close();
  });

  it('creates a post with its channels, colors the cells by date, edits and cancels it', async () => {
    const { call, close } = await setup();
    const yesterday = planDay(Date.now() - DAY);
    const created = await call('POST', '/api/admin/plan', { title: 'Что нового v1.2.0', rubric: 'devlog', plannedDate: yesterday, channels: ['telegram', 'boosty'] });
    expect(created.statusCode).toBe(200);
    const item = created.json<PlanItem>();
    expect(item.cells.telegram.state).toBe('overdue');
    expect(item.cells.boosty.state).toBe('overdue');
    expect(item.cells.tiktok.state).toBe('none');
    expect(item.publishedDate).toBeNull();

    // Boosty a day later: its own date
    const tomorrow = planDay(Date.now() + DAY);
    let next = (await call('PUT', `/api/admin/plan/${item.id}/cells/boosty`, { planned: true, plannedDate: tomorrow })).json<PlanItem>();
    expect(next.cells.boosty).toMatchObject({ state: 'planned', ownDate: tomorrow, plannedDate: tomorrow });

    // Telegram marked published by hand, with a link and numbers
    next = (
      await call('PUT', `/api/admin/plan/${item.id}/cells/telegram`, { planned: true, publishedDate: yesterday, url: 'https://t.me/checkblade/5', views: 120 })
    ).json<PlanItem>();
    expect(next.cells.telegram).toMatchObject({ state: 'published', source: 'manual', url: 'https://t.me/checkblade/5', numbers: { views: 120, likes: null, comments: null } });
    expect(next.publishedDate).toBe(yesterday);

    // Moving the post moves the cells without a date of their own
    next = (await call('PUT', `/api/admin/plan/${item.id}`, { plannedDate: tomorrow, title: 'Что нового v1.2' })).json<PlanItem>();
    expect(next).toMatchObject({ title: 'Что нового v1.2', rubric: 'devlog', plannedDate: tomorrow });

    // Cancelled: unpublished cells are neither planned nor overdue, published ones stay
    next = (await call('PUT', `/api/admin/plan/${item.id}`, { cancelled: true, cancelReason: 'вошло в следующий' })).json<PlanItem>();
    expect(next).toMatchObject({ cancelled: true, cancelReason: 'вошло в следующий' });
    expect(next.cells.boosty.state).toBe('cancelled');
    expect(next.cells.telegram.state).toBe('published');
    // Back in the plan: the reason goes
    next = (await call('PUT', `/api/admin/plan/${item.id}`, { cancelled: false })).json<PlanItem>();
    expect(next).toMatchObject({ cancelled: false, cancelReason: '' });
    await close();
  });

  it('takes a channel off, refuses bad input, deletes', async () => {
    const { call, close } = await setup();
    const item = (await call('POST', '/api/admin/plan', { title: 'Партия Морфи', rubric: 'game', channels: ['vk'] })).json<PlanItem>();
    expect(item.cells.vk.state).toBe('planned');
    const off = (await call('PUT', `/api/admin/plan/${item.id}/cells/vk`, { planned: false })).json<PlanItem>();
    expect(off.cells.vk.state).toBe('none');

    expect((await call('POST', '/api/admin/plan', { title: '', rubric: 'game' })).statusCode).toBe(400);
    expect((await call('POST', '/api/admin/plan', { title: 'x', rubric: 'nope' })).statusCode).toBe(400);
    expect((await call('POST', '/api/admin/plan', { title: 'x', rubric: 'game', plannedDate: '2026-13-45' })).statusCode).toBe(400);
    expect((await call('PUT', `/api/admin/plan/${item.id}/cells/myspace`, { planned: true })).statusCode).toBe(400);
    expect((await call('PUT', `/api/admin/plan/${item.id}/cells/vk`, { planned: true, url: 'javascript:alert(1)' })).statusCode).toBe(400);

    expect((await call('DELETE', `/api/admin/plan/${item.id}`)).statusCode).toBe(200);
    expect((await call('GET', '/api/admin/plan')).json()).toEqual([]);
    expect((await call('DELETE', `/api/admin/plan/${item.id}`)).statusCode).toBe(404);
    await close();
  });

  it('a publication linked to the post publishes its cells, with the networks’ numbers', async () => {
    const fake = fakeFetch((url) => {
      if (url === `${TG}/sendMessage`) return { body: { ok: true, result: { message_id: 7, chat: { username: 'checkblade' } } } };
      if (url === `${VK}/wall.post`) return { body: { response: { post_id: 55 } } };
      if (url === `${VK}/wall.getById`) return { body: { response: { items: [{ id: 55, date: 0, text: '', views: { count: 300 }, likes: { count: 12 }, comments: { count: 3 } }] } } };
      return { status: 404, body: { error: url } };
    });
    vi.stubGlobal('fetch', fake.fetch);
    const { call, db, config, close } = await setup();
    const settings = resolveSettings(db, socialBase(config));
    saveAccount(db, settings, { network: 'telegram', accountId: '-1001', name: 'Checkblade', url: null, avatar: null, tokens: { access: '123:ABC' }, expiresAt: null, extra: { channel: '@checkblade' } });
    saveAccount(db, settings, { network: 'vk', accountId: '42', name: 'Checkblade', url: null, avatar: null, tokens: { access: 'vk-token' }, expiresAt: null, extra: { groupId: '42' } });

    const item = (await call('POST', '/api/admin/plan', { title: 'Dev log', rubric: 'devlog', plannedDate: planDay(Date.now()), channels: ['telegram', 'vk', 'boosty'] })).json<PlanItem>();
    const posted = await call('POST', '/api/admin/social/posts', { kind: 'post', text: 'Что нового', networks: ['telegram', 'vk'], planId: item.id });
    expect(posted.statusCode).toBe(200);
    await idle();

    const [after] = (await call('GET', '/api/admin/plan')).json<PlanItem[]>();
    expect(after.postIds).toEqual([posted.json().id]);
    expect(after.cells.vk).toMatchObject({ state: 'published', source: 'panel', url: 'https://vk.com/wall-42_55' });
    expect(after.cells.telegram).toMatchObject({ state: 'published', source: 'panel' });
    expect(after.cells.boosty.state).toBe('planned');
    expect(after.publishedDate).toBe(planDay(Date.now()));

    // A published cell can't be taken off here
    expect((await call('PUT', `/api/admin/plan/${item.id}/cells/vk`, { planned: false })).statusCode).toBe(409);

    const stats = (await call('GET', '/api/admin/plan/stats')).json();
    expect(stats.cells).toEqual({ [`${item.id}:vk`]: { views: 300, likes: 12, comments: 3 } });
    expect(stats.errors).toEqual([]);

    // A publication can't point at a post that isn't in the plan
    expect((await call('POST', '/api/admin/social/posts', { kind: 'post', text: 'x', networks: ['telegram'], planId: 999 })).statusCode).toBe(400);
    await close();
  });

  it('keeps a cell’s materials as a draft and publishes it from the plan', async () => {
    const fake = fakeFetch((url) => {
      if (url === `${TG}/sendVideo`) return { body: { ok: true, result: { message_id: 9, chat: { username: 'checkblade' } } } };
      return { status: 404, body: { error: url } };
    });
    vi.stubGlobal('fetch', fake.fetch);
    const { app, call, cookie, db, config, close } = await setup();
    const settings = resolveSettings(db, socialBase(config));
    saveAccount(db, settings, { network: 'telegram', accountId: '-1001', name: 'Checkblade', url: null, avatar: null, tokens: { access: '123:ABC' }, expiresAt: null, extra: { channel: '@checkblade' } });
    const upload = async (type: string, name: string) =>
      (
        await app.inject({ method: 'POST', url: '/api/admin/social/media', headers: { cookie, 'content-type': type, 'x-file-name': name }, payload: Buffer.from(name) })
      ).json();
    const video = await upload('video/mp4', 'legall.mp4');

    const item = (await call('POST', '/api/admin/plan', { title: 'Мат Легаля', rubric: 'game', channels: ['boosty'] })).json<PlanItem>();
    // Nothing to send yet
    expect((await call('POST', `/api/admin/plan/${item.id}/cells/telegram/publish`, {})).statusCode).toBe(400);
    // Boosty is published by hand; a YouTube video isn't a post
    expect((await call('PUT', `/api/admin/plan/${item.id}/cells/boosty/draft`, { text: 'x' })).statusCode).toBe(400);
    expect((await call('PUT', `/api/admin/plan/${item.id}/cells/youtube/draft`, { kind: 'post' })).statusCode).toBe(400);
    expect((await call('PUT', `/api/admin/plan/${item.id}/cells/telegram/draft`, { mediaId: '00000000-0000-4000-8000-000000000000' })).statusCode).toBe(400);

    // A draft plans the cell and keeps its file from housekeeping
    const drafted = (await call('PUT', `/api/admin/plan/${item.id}/cells/telegram/draft`, { kind: 'short', title: 'Ловушка 1750 года', text: 'Смотрите до конца', mediaId: video.id })).json<PlanItem>();
    expect(drafted.cells.telegram.state).toBe('planned');
    expect(drafted.cells.telegram.draft).toMatchObject({ kind: 'short', title: 'Ловушка 1750 года', media: { id: video.id, name: 'legall.mp4' } });
    db.prepare('UPDATE social_media SET created_at = 0').run();
    purgeOldMedia(db, config.DATA_DIR);
    expect((await call('GET', '/api/admin/plan')).json<PlanItem[]>()[0].cells.telegram.draft?.media?.id).toBe(video.id);

    const published = await call('POST', `/api/admin/plan/${item.id}/cells/telegram/publish`, {});
    expect(published.statusCode).toBe(200);
    expect(published.json()).toMatchObject({ kind: 'short', title: 'Ловушка 1750 года', planId: item.id });
    await idle();
    const [after] = (await call('GET', '/api/admin/plan')).json<PlanItem[]>();
    expect(after.cells.telegram).toMatchObject({ state: 'published', source: 'panel', url: 'https://t.me/checkblade/9', draft: null });
    expect((await call('POST', `/api/admin/plan/${item.id}/cells/telegram/publish`, {})).statusCode).toBe(409);
    expect((await call('POST', `/api/admin/plan/${item.id}/cells/telegram/cancel`, {})).statusCode).toBe(409);

    // A scheduled one is taken back, its materials a draft again
    await call('PUT', `/api/admin/plan/${item.id}/cells/vk/draft`, { kind: 'post', text: 'Завтра' });
    expect((await call('POST', `/api/admin/plan/${item.id}/cells/vk/publish`, { publishAt: Date.now() + DAY })).statusCode).toBe(409); // VK isn't linked
    saveAccount(db, settings, { network: 'vk', accountId: '42', name: 'Checkblade', url: null, avatar: null, tokens: { access: 'vk-token' }, expiresAt: null, extra: { groupId: '42' } });
    expect((await call('POST', `/api/admin/plan/${item.id}/cells/vk/publish`, { publishAt: Date.now() + DAY })).statusCode).toBe(200);
    let cells = (await call('GET', '/api/admin/plan')).json<PlanItem[]>()[0].cells;
    expect(cells.vk).toMatchObject({ draft: null, pending: { status: 'scheduled' } });
    cells = (await call('POST', `/api/admin/plan/${item.id}/cells/vk/cancel`, {})).json<PlanItem>().cells;
    expect(cells.vk).toMatchObject({ state: 'planned', pending: null, draft: { kind: 'post', text: 'Завтра' } });
    expect((await call('GET', '/api/admin/social/posts')).json()).toHaveLength(1);
    await close();
  });

  it('a cell with a failed publication is retried or taken back, not published again', async () => {
    const fake = fakeFetch(() => ({ status: 400, body: { ok: false, description: 'Bad Request: chat not found' } }));
    vi.stubGlobal('fetch', fake.fetch);
    const { call, db, config, close } = await setup();
    const settings = resolveSettings(db, socialBase(config));
    saveAccount(db, settings, { network: 'telegram', accountId: '-1001', name: 'Checkblade', url: null, avatar: null, tokens: { access: '123:ABC' }, expiresAt: null, extra: { channel: '@checkblade' } });
    const item = (await call('POST', '/api/admin/plan', { title: 'Dev log', rubric: 'devlog', channels: ['telegram'] })).json<PlanItem>();
    await call('PUT', `/api/admin/plan/${item.id}/cells/telegram/draft`, { kind: 'post', text: 'Что нового' });
    expect((await call('POST', `/api/admin/plan/${item.id}/cells/telegram/publish`, {})).statusCode).toBe(200);
    await idle();
    expect((await call('GET', '/api/admin/plan')).json<PlanItem[]>()[0].cells.telegram.pending).toMatchObject({ status: 'failed' });

    // A script saving a new draft can't leave the failed one behind
    await call('PUT', `/api/admin/plan/${item.id}/cells/telegram/draft`, { kind: 'post', text: 'Ещё раз' });
    const again = await call('POST', `/api/admin/plan/${item.id}/cells/telegram/publish`, {});
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toContain('повторите или отмените');
    // Taken back: the cell's own newer draft stays
    const cells = (await call('POST', `/api/admin/plan/${item.id}/cells/telegram/cancel`, {})).json<PlanItem>().cells;
    expect(cells.telegram).toMatchObject({ pending: null, draft: { text: 'Ещё раз' } });
    await close();
  });

  it('cancelling or deleting a post takes back what is queued for it', async () => {
    const { call, db, config, close } = await setup();
    const settings = resolveSettings(db, socialBase(config));
    saveAccount(db, settings, { network: 'vk', accountId: '42', name: 'Checkblade', url: null, avatar: null, tokens: { access: 'vk-token' }, expiresAt: null, extra: { groupId: '42' } });
    const item = (await call('POST', '/api/admin/plan', { title: 'Анонс', rubric: 'other', channels: ['vk'] })).json<PlanItem>();
    const schedule = async () => {
      await call('PUT', `/api/admin/plan/${item.id}/cells/vk/draft`, { kind: 'post', text: 'Завтра' });
      expect((await call('POST', `/api/admin/plan/${item.id}/cells/vk/publish`, { publishAt: Date.now() + DAY })).statusCode).toBe(200);
    };
    const queued = async () => (await call('GET', '/api/admin/social/posts')).json<unknown[]>().length;

    await schedule();
    const cancelled = (await call('PUT', `/api/admin/plan/${item.id}`, { cancelled: true })).json<PlanItem>();
    expect(cancelled.cells.vk).toMatchObject({ state: 'cancelled', pending: null, draft: { text: 'Завтра' } });
    expect(await queued()).toBe(0);

    await call('PUT', `/api/admin/plan/${item.id}`, { cancelled: false });
    await schedule();
    // Being sent: nothing changes
    const [post] = (await call('GET', '/api/admin/social/posts')).json<{ id: number }[]>();
    db.prepare('UPDATE social_posts SET targets = ? WHERE id = ?').run(JSON.stringify({ vk: { status: 'publishing' } }), post.id);
    expect((await call('DELETE', `/api/admin/plan/${item.id}`)).statusCode).toBe(409);
    db.prepare('UPDATE social_posts SET targets = ? WHERE id = ?').run(JSON.stringify({ vk: { status: 'scheduled' } }), post.id);
    expect((await call('DELETE', `/api/admin/plan/${item.id}`)).statusCode).toBe(200);
    expect(await queued()).toBe(0);
    await close();
  });
});
