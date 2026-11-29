import { afterEach, describe, expect, it, vi } from 'vitest';
import { socialConfig } from '../src/app.js';
import { publishDue } from '../src/social/posts.js';
import { fakeFetch, login, makeApp } from './helpers.js';

const TOKEN = '123:telegram-token';
const CONNECTED = { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHANNEL: '@checkblade', VK_TOKEN: 'vk-token', VK_GROUP_ID: '42' };

/** Telegram and VK as they answer when all goes well; `fail` makes a method answer an error */
function networks(fail: Partial<Record<string, { status?: number; body: unknown }>> = {}) {
  return fakeFetch((url) => {
    const method = url.split('/').pop()!.split('?')[0];
    if (fail[method]) return fail[method];
    if (url.startsWith('https://api.telegram.org/')) {
      const result: Record<string, unknown> = {
        getChat: { title: 'Checkblade', description: 'Old', username: 'checkblade' },
        getChatMemberCount: 120,
        sendMessage: { message_id: 7, chat: { username: 'checkblade' } },
        sendPhoto: { message_id: 8, chat: { username: 'checkblade' } },
        sendVideo: { message_id: 9, chat: { username: 'checkblade' } },
      };
      return { body: { ok: true, result: result[method] ?? true } };
    }
    if (url.startsWith('https://api.vk.com/method/')) {
      const response: Record<string, unknown> = {
        'groups.getById': { groups: [{ name: 'Checkblade', description: 'VK text', site: '', screen_name: 'checkblade', members_count: 55 }] },
        'wall.post': { post_id: 300 },
        'video.save': { upload_url: 'https://upload.vk.test/video', video_id: 2, owner_id: -42 },
        'photos.getWallUploadServer': { upload_url: 'https://upload.vk.test/photo' },
        'photos.saveWallPhoto': [{ id: 5, owner_id: -42 }],
        'stats.get': [{ period_from: 1_790_000_000, visitors: { views: 40, visitors: 30 }, reach: { reach: 90 }, activity: { subscribed: 3, unsubscribed: 1 } }],
        'wall.get': { items: [{ id: 300, date: 1_790_000_000, text: 'Ход дня', views: { count: 77 }, likes: { count: 5 }, reposts: { count: 1 }, comments: { count: 2 } }] },
        'groups.edit': 1,
      };
      return { body: { response: response[method] ?? 1 } };
    }
    if (url.startsWith('https://upload.vk.test/')) return { body: { server: 1, photo: '[]', hash: 'h' } };
    return { status: 404, body: {} };
  });
}

async function setup(overrides = CONNECTED, fake = networks()) {
  vi.stubGlobal('fetch', fake.fetch);
  const made = await makeApp(overrides);
  const cookie = await login(made.app);
  cleanup.push(made.close);
  const social = socialConfig(made.config);
  const inject = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) =>
    made.app.inject({ method, url, headers: { cookie }, payload: payload as never });
  return { ...made, cookie, social, fake, inject };
}

const cleanup: (() => Promise<void>)[] = [];
afterEach(async () => {
  vi.unstubAllGlobals();
  while (cleanup.length) await cleanup.pop()!();
});

const later = () => Date.now() + 60 * 60 * 1000;

describe('social networks', () => {
  it('without settings: nothing connected, and posts are refused with what to set', async () => {
    const { inject } = await setup({} as typeof CONNECTED);
    const status = (await inject('GET', '/api/admin/social/status')).json();
    expect(status.networks.telegram.configured).toBe(false);
    expect(status.networks.vk.configured).toBe(false);
    const profile = await inject('GET', '/api/admin/social/profile/telegram');
    expect(profile.statusCode).toBe(503);
    expect(profile.json().error).toContain('TELEGRAM_BOT_TOKEN');
    expect((await inject('POST', '/api/admin/social/posts', { text: 'Привет', networks: ['vk'] })).statusCode).toBe(409);
  });

  it('a scheduled post waits for its time, then goes to both networks with links', async () => {
    const { inject, db, social, config, fake } = await setup();
    const publishAt = later();
    const post = (await inject('POST', '/api/admin/social/posts', { text: 'Ход дня: 10.Nxb5', networks: ['telegram', 'vk'], publishAt })).json();
    expect(post.targets).toEqual({ telegram: { status: 'scheduled' }, vk: { status: 'scheduled' } });

    expect(await publishDue(db, config.DATA_DIR, social, publishAt - 1)).toBe(0);
    expect(await publishDue(db, config.DATA_DIR, social, publishAt)).toBe(2);
    const [saved] = (await inject('GET', '/api/admin/social/posts')).json();
    expect(saved.targets.telegram).toMatchObject({ status: 'published', url: 'https://t.me/checkblade/7' });
    expect(saved.targets.vk).toMatchObject({ status: 'published', url: 'https://vk.com/wall-42_300' });
    const sent = fake.calls.find((c) => c.url.endsWith('/sendMessage'))!;
    expect(JSON.parse(String(sent.init.body))).toMatchObject({ chat_id: '@checkblade', text: 'Ход дня: 10.Nxb5' });
    const wall = new URLSearchParams(String(fake.calls.find((c) => c.url.endsWith('/wall.post'))!.init.body));
    expect(wall.get('owner_id')).toBe('-42');
    expect(wall.get('from_group')).toBe('1');
  });

  it('a network that fails does not stop the other; retry publishes it', async () => {
    const fake = networks({ 'wall.post': { body: { error: { error_code: 15, error_msg: 'Access denied' } } } });
    const { inject, db, social, config } = await setup(CONNECTED, fake);
    const { id, publishAt } = (await inject('POST', '/api/admin/social/posts', { text: 'Пост', networks: ['telegram', 'vk'], publishAt: later() })).json();
    await publishDue(db, config.DATA_DIR, social, publishAt);
    let [post] = (await inject('GET', '/api/admin/social/posts')).json();
    expect(post.targets.telegram.status).toBe('published');
    expect(post.targets.vk).toMatchObject({ status: 'failed', error: expect.stringContaining('нет прав') });
    // Only what failed is tried again
    vi.stubGlobal('fetch', networks().fetch);
    post = (await inject('POST', `/api/admin/social/posts/${id}/retry`)).json();
    expect(post.targets.vk.status).toBe('scheduled');
    expect(post.targets.telegram.status).toBe('published');
    await vi.waitFor(async () => {
      const [after] = (await inject('GET', '/api/admin/social/posts')).json();
      expect(after.targets.vk.status).toBe('published');
    });
    // A post with something published can't be deleted here
    expect((await inject('DELETE', `/api/admin/social/posts/${id}`)).statusCode).toBe(409);
  });

  it('"now" publishes at once, in the background', async () => {
    const { inject } = await setup();
    await inject('POST', '/api/admin/social/posts', { text: 'Сейчас', networks: ['telegram'] });
    await vi.waitFor(async () => {
      const [post] = (await inject('GET', '/api/admin/social/posts')).json();
      expect(post.targets.telegram.status).toBe('published');
    });
  });

  it('a video: uploaded, then sent to Telegram as a video and to VK as an attachment', async () => {
    const { app, cookie, inject, db, social, config, fake } = await setup();
    const upload = await app.inject({
      method: 'POST',
      url: '/api/admin/social/media',
      headers: { cookie, 'content-type': 'video/webm', 'x-file-name': encodeURIComponent('Иайдо.webm') },
      payload: Buffer.from('fake video bytes'),
    });
    expect(upload.statusCode).toBe(200);
    const media = upload.json();
    expect(media).toMatchObject({ name: 'Иайдо.webm', type: 'video/webm', size: 16 });
    expect((await inject('GET', `/api/admin/social/media/${media.id}`)).body).toBe('fake video bytes');

    const { publishAt } = (
      await inject('POST', '/api/admin/social/posts', { text: 'Иайдо: один удар', mediaId: media.id, networks: ['telegram', 'vk'], publishAt: later() })
    ).json();
    await publishDue(db, config.DATA_DIR, social, publishAt);
    expect(fake.calls.some((c) => c.url.endsWith('/sendVideo') && c.init.body instanceof FormData)).toBe(true);
    expect(fake.calls.some((c) => c.url === 'https://upload.vk.test/video')).toBe(true);
    const wall = new URLSearchParams(String(fake.calls.find((c) => c.url.endsWith('/wall.post'))!.init.body));
    expect(wall.get('attachments')).toBe('video-42_2');
  });

  it('refuses unsupported files, empty posts and captions past the limit', async () => {
    const { app, cookie, inject } = await setup();
    const gif = await app.inject({ method: 'POST', url: '/api/admin/social/media', headers: { cookie, 'content-type': 'image/gif' }, payload: Buffer.from('GIF89a') });
    expect(gif.statusCode).toBe(415);
    expect((await inject('POST', '/api/admin/social/posts', { text: '  ', networks: ['telegram'] })).statusCode).toBe(400);
    const photo = (
      await app.inject({ method: 'POST', url: '/api/admin/social/media', headers: { cookie, 'content-type': 'image/png' }, payload: Buffer.from('png') })
    ).json();
    const long = await inject('POST', '/api/admin/social/posts', { text: 'x'.repeat(1100), mediaId: photo.id, networks: ['telegram'] });
    expect(long.statusCode).toBe(400);
    expect(long.json().error).toContain('1024');
    // The same text is fine for VK
    expect((await inject('POST', '/api/admin/social/posts', { text: 'x'.repeat(1100), mediaId: photo.id, networks: ['vk'], publishAt: later() })).statusCode).toBe(200);
  });

  it('a scheduled post can be deleted', async () => {
    const { inject } = await setup();
    const { id } = (await inject('POST', '/api/admin/social/posts', { text: 'Позже', networks: ['vk'], publishAt: later() })).json();
    expect((await inject('DELETE', `/api/admin/social/posts/${id}`)).statusCode).toBe(200);
    expect((await inject('GET', '/api/admin/social/posts')).json()).toEqual([]);
  });

  it('profiles: Telegram changes only what differs; VK edits the community', async () => {
    const { inject, fake } = await setup();
    expect((await inject('GET', '/api/admin/social/profile/telegram')).json()).toEqual({ title: 'Checkblade', description: 'Old', username: 'checkblade', members: 120 });
    expect((await inject('PUT', '/api/admin/social/profile/telegram', { title: 'Checkblade', description: 'Новое описание' })).statusCode).toBe(200);
    expect(fake.calls.some((c) => c.url.endsWith('/setChatTitle'))).toBe(false);
    expect(JSON.parse(String(fake.calls.find((c) => c.url.endsWith('/setChatDescription'))!.init.body)).description).toBe('Новое описание');

    expect((await inject('PUT', '/api/admin/social/profile/vk', { description: 'Разбор партий', website: 'https://checkblade.ru' })).statusCode).toBe(200);
    const edit = new URLSearchParams(String(fake.calls.find((c) => c.url.endsWith('/groups.edit'))!.init.body));
    expect(edit.get('description')).toBe('Разбор партий');
    expect(edit.get('website')).toBe('https://checkblade.ru');
    expect((await inject('PUT', '/api/admin/social/profile/vk', { website: 'not a url' })).statusCode).toBe(400);
  });

  it('statistics: Telegram subscribers by day, VK reach and posts', async () => {
    const { inject } = await setup();
    const telegram = (await inject('GET', '/api/admin/social/stats/telegram?days=30')).json();
    expect(telegram.members).toBe(120);
    expect(telegram.byDay).toEqual([{ date: new Date().toISOString().slice(0, 10), members: 120 }]);
    const vk = (await inject('GET', '/api/admin/social/stats/vk?days=30')).json();
    expect(vk.members).toBe(55);
    expect(vk.byDay[0]).toMatchObject({ visitors: 30, views: 40, reach: 90, subscribed: 3, unsubscribed: 1 });
    expect(vk.posts[0]).toMatchObject({ url: 'https://vk.com/wall-42_300', views: 77 });
  });

  it('a bad token is a clear message', async () => {
    const { inject } = await setup(CONNECTED, networks({ getChat: { status: 401, body: { ok: false, description: 'Unauthorized' } } }));
    const response = await inject('GET', '/api/admin/social/profile/telegram');
    expect(response.statusCode).toBe(502);
    expect(response.json().error).toBe('Telegram: токен бота недействителен');
  });
});
