import { afterEach, describe, expect, it, vi } from 'vitest';
import { socialBase } from '../src/app.js';
import { saveAccount } from '../src/social/accounts.js';
import type { Network } from '../src/social/common.js';
import { publicMediaUrl } from '../src/social/media.js';
import { idle, publishDue } from '../src/social/posts.js';
import { resolveSettings } from '../src/social/settings.js';
import { fakeFetch, login, makeApp } from './helpers.js';

const TG = 'https://api.telegram.org/bot123:ABC';
const VK = 'https://api.vk.com/method';
const YT_UPLOAD = 'https://www.googleapis.com/upload/youtube/v3';
const TIKTOK = 'https://open.tiktokapis.com/v2';
const IG = 'https://graph.facebook.com/v27.0';
const HOUR = 60 * 60 * 1000;

afterEach(() => vi.unstubAllGlobals());

type Fake = ReturnType<typeof fakeFetch>;

async function setup(fake: Fake, linked: Network[] = []) {
  vi.stubGlobal('fetch', fake.fetch);
  const made = await makeApp();
  const cookie = await login(made.app);
  const settings = resolveSettings(made.db, socialBase(made.config));
  const accounts = {
    youtube: { accountId: 'UC1', name: 'Checkblade', tokens: { access: 'yt-token', refresh: 'yt-refresh' }, expiresAt: Date.now() + HOUR, extra: {} },
    tiktok: { accountId: 'open1', name: 'Checkblade', tokens: { access: 'tt-token', refresh: 'tt-refresh' }, expiresAt: Date.now() + HOUR, extra: { username: 'checkblade' } },
    instagram: { accountId: '1789', name: 'checkblade', tokens: { access: 'ig-token' }, expiresAt: Date.now() + 50 * 24 * HOUR, extra: {} },
    telegram: { accountId: '-1001', name: 'Checkblade', tokens: { access: '123:ABC' }, expiresAt: null, extra: { channel: '@checkblade' } },
    vk: { accountId: '42', name: 'Checkblade', tokens: { access: 'vk-token' }, expiresAt: null, extra: { groupId: '42' } },
  };
  for (const network of linked) saveAccount(made.db, settings, { network, url: null, avatar: null, ...accounts[network] });
  const upload = async (type: string, bytes: Buffer, name = 'file', meta: Record<string, string> = {}) => {
    const response = await made.app.inject({
      method: 'POST',
      url: '/api/admin/social/media',
      headers: { cookie, 'content-type': type, 'x-file-name': encodeURIComponent(name), ...meta },
      payload: bytes,
    });
    return response;
  };
  // A publication due now starts publishing in the background: wait for that run
  const post = async (body: unknown) => {
    const response = await made.app.inject({ method: 'POST', url: '/api/admin/social/posts', headers: { cookie }, payload: body as object });
    await idle();
    return response;
  };
  const posts = async () => (await made.app.inject({ method: 'GET', url: '/api/admin/social/posts', headers: { cookie } })).json();
  return { ...made, cookie, settings, upload, post, posts };
}

const tgOk = (result: unknown) => ({ body: { ok: true, result } });
const vkOk = (response: unknown) => ({ body: { response } });

describe('social: status and linking', () => {
  it('lists the networks, the keys OAuth ones still need, and links Telegram and VK with a token', async () => {
    const fake = fakeFetch((url, init) => {
      if (url === `${TG}/getMe`) return tgOk({ id: 99, username: 'checkblade_bot' });
      if (url === `${TG}/getChat`) return tgOk({ id: -1001, title: 'Checkblade', username: 'checkblade', type: 'channel', photo: { small_file_id: 'small1', big_file_id: 'big1' } });
      if (url === `${TG}/getFile`) return tgOk({ file_path: 'photos/file_7.jpg' });
      if (url === 'https://api.telegram.org/file/bot123:ABC/photos/file_7.jpg') return { body: 'jpeg-bytes' };
      if (url === `${TG}/getChatMember`) return tgOk({ status: 'administrator', can_post_messages: true });
      if (url === `${VK}/groups.getById`) return vkOk({ groups: [{ id: 42, name: 'Checkblade', screen_name: 'checkblade', photo_100: 'https://vk.example/a.jpg' }] });
      if (url === `${VK}/groups.get`) return vkOk({ count: 1, items: [42] });
      return { status: 404, body: { url, method: init.method } };
    });
    const { app, db, cookie, close } = await setup(fake);
    try {
      let status = (await app.inject({ method: 'GET', url: '/api/admin/social/status', headers: { cookie } })).json();
      expect(status.networks.youtube).toMatchObject({ account: null, oauth: true, missing: 'ключи приложения в разделе «Ключи и прокси»' });
      expect(status.networks.telegram).toMatchObject({ account: null, oauth: false, missing: null });
      expect(status.kinds.post).toEqual(['instagram', 'telegram', 'vk']);

      const badToken = await app.inject({ method: 'POST', url: '/api/admin/social/accounts/telegram', headers: { cookie }, payload: { token: 'nope', channel: '@checkblade' } });
      expect(badToken.statusCode).toBe(400);
      const tg = await app.inject({ method: 'POST', url: '/api/admin/social/accounts/telegram', headers: { cookie }, payload: { token: '123:ABC', channel: '@checkblade' } });
      expect(tg.statusCode).toBe(200);
      const vk = await app.inject({ method: 'POST', url: '/api/admin/social/accounts/vk', headers: { cookie }, payload: { token: 'vk1.a.token-long-enough-for-checks', groupId: '42' } });
      expect(vk.statusCode).toBe(200);

      status = (await app.inject({ method: 'GET', url: '/api/admin/social/status', headers: { cookie } })).json();
      expect(status.networks.telegram.account).toMatchObject({ name: 'Checkblade', url: 'https://t.me/checkblade', extra: { channel: '@checkblade', bot: 'checkblade_bot' } });
      // The channel's avatar, downloaded through the bot and kept as a picture: no token in it
      expect(status.networks.telegram.account.avatar).toBe(`data:image/jpeg;base64,${Buffer.from('"jpeg-bytes"').toString('base64')}`);
      expect(status.networks.vk.account).toMatchObject({ name: 'Checkblade', url: 'https://vk.com/checkblade' });
      // No tokens in the panel's answer, and none in plain text in the database
      expect(JSON.stringify(status)).not.toContain('123:ABC');
      const secrets = (db.prepare('SELECT secrets FROM social_accounts').all() as { secrets: string }[]).map((r) => r.secrets).join();
      expect(secrets).not.toContain('123:ABC');
      expect(secrets).not.toContain('vk1.a.token');

      const unlink = await app.inject({ method: 'DELETE', url: '/api/admin/social/accounts/vk', headers: { cookie } });
      expect(unlink.statusCode).toBe(200);
      status = (await app.inject({ method: 'GET', url: '/api/admin/social/status', headers: { cookie } })).json();
      expect(status.networks.vk.account).toBeNull();
    } finally {
      await close();
    }
  });

  it('refuses a bot that cannot post in the channel', async () => {
    const fake = fakeFetch((url) => {
      if (url === `${TG}/getMe`) return tgOk({ id: 99, username: 'checkblade_bot' });
      if (url === `${TG}/getChat`) return tgOk({ id: -1001, title: 'Checkblade', type: 'channel' });
      if (url === `${TG}/getChatMember`) return tgOk({ status: 'member' });
      return { status: 404 };
    });
    const { app, cookie, close } = await setup(fake);
    try {
      const response = await app.inject({ method: 'POST', url: '/api/admin/social/accounts/telegram', headers: { cookie }, payload: { token: '123:ABC', channel: '-1001' } });
      expect(response.statusCode).toBe(400);
      expect(response.json().error).toContain('@checkblade_bot');
    } finally {
      await close();
    }
  });
});

describe("social: VK with the community's own key", () => {
  it('links with it, posts text only (a photo left out, videos refused) and keeps the statistics it can', async () => {
    const group = { id: 42, name: 'Checkblade', screen_name: 'club42', members_count: 17 };
    const fake = fakeFetch((url, init) => {
      const body = new URLSearchParams(String(init.body));
      if (url === `${VK}/groups.getById`) return vkOk({ groups: [group] });
      // A user-only method: VK answers a community key with error 27
      if (url === `${VK}/groups.get` || url.startsWith(`${VK}/photos.`) || url === `${VK}/stats.get`) {
        return { body: { error: { error_code: 27, error_msg: 'Group authorization failed: method is unavailable with group auth.' } } };
      }
      if (url === `${VK}/wall.post`) return vkOk({ post_id: 11, message: body.get('message') });
      if (url === `${VK}/wall.getById`) return vkOk({ items: [{ id: 11, views: { count: 5 }, likes: { count: 1 } }] });
      return { status: 404 };
    });
    const { app, cookie, upload, post, posts, close } = await setup(fake, ['instagram']);
    try {
      const linked = await app.inject({ method: 'POST', url: '/api/admin/social/accounts/vk', headers: { cookie }, payload: { token: 'vk1.a.community-key-long-enough', groupId: '42' } });
      expect(linked.statusCode).toBe(200);
      const status = (await app.inject({ method: 'GET', url: '/api/admin/social/status', headers: { cookie } })).json();
      expect(status.networks.vk.account.extra).toEqual({ groupId: '42', mode: 'group' });
      // Without group_id VK answers with the key's own community: it was checked
      expect(fake.calls.some((c) => c.url === `${VK}/groups.getById` && !new URLSearchParams(String(c.init.body)).has('group_id'))).toBe(true);

      const photo = (await upload('image/jpeg', Buffer.from('jpeg'), 'a.jpg')).json();
      expect((await post({ kind: 'post', text: 'Ход дня', mediaId: photo.id, networks: ['vk'] })).statusCode).toBe(200);
      const [result] = await posts();
      expect(result.targets.vk).toMatchObject({ status: 'published', url: 'https://vk.com/wall-42_11' });
      expect(result.targets.vk.warning).toContain('только текст');
      const wall = new URLSearchParams(String(fake.calls.find((c) => c.url === `${VK}/wall.post`)!.init.body));
      expect(wall.get('message')).toBe('Ход дня');
      expect(wall.has('attachments')).toBe(false);

      const video = (await upload('video/mp4', Buffer.alloc(10), 'v.mp4')).json();
      const refused = await post({ kind: 'video', title: 'T', mediaId: video.id, networks: ['vk'] });
      expect(refused.statusCode).toBe(400);
      expect(refused.json().error).toContain('ключом сообщества');

      // The card's numbers: members, and the views and likes of the post published from here
      const history = (await app.inject({ method: 'GET', url: '/api/admin/social/history', headers: { cookie } })).json();
      expect(history.vk.byDay).toEqual([{ date: new Date().toISOString().slice(0, 10), followers: 17, views: 5, likes: 1 }]);

      const profile = await app.inject({ method: 'PUT', url: '/api/admin/social/profile/vk', headers: { cookie }, payload: { title: 'X' } });
      expect(profile.statusCode).toBe(409);
    } finally {
      await close();
    }
  });
});

describe('social: uploads', () => {
  it('streams a file to disk with what the panel measured, and refuses other types and oversized files', async () => {
    const { upload, app, cookie, close } = await setup(fakeFetch(() => ({ status: 404 })));
    try {
      const video = await upload('video/mp4', Buffer.alloc(1000, 1), 'clip.mp4', { 'x-media-width': '1080', 'x-media-height': '1920', 'x-media-duration': '12.5' });
      expect(video.statusCode).toBe(200);
      expect(video.json()).toMatchObject({ name: 'clip.mp4', type: 'video/mp4', size: 1000, width: 1080, height: 1920, duration: 12.5 });
      const back = await app.inject({ method: 'GET', url: `/api/admin/social/media/${video.json().id}`, headers: { cookie, range: 'bytes=10-19' } });
      expect(back.statusCode).toBe(206);
      expect(back.rawPayload.length).toBe(10);

      expect((await upload('image/gif', Buffer.alloc(10))).statusCode).toBe(415);
      expect((await upload('image/jpeg', Buffer.alloc(0))).statusCode).toBe(400);
      const big = await upload('image/jpeg', Buffer.alloc(21 * 1024 * 1024));
      expect(big.statusCode).toBe(413);
      expect(big.json().error).toContain('20 МБ');
    } finally {
      await close();
    }
  });
});

describe('social: what each kind accepts', () => {
  it('checks networks, files, titles and limits before scheduling', async () => {
    const { upload, post, db, close } = await setup(fakeFetch(() => ({ status: 404 })), ['youtube', 'tiktok', 'instagram', 'telegram', 'vk']);
    try {
      const video = (await upload('video/mp4', Buffer.alloc(100), 'v.mp4')).json();
      const png = (await upload('image/png', Buffer.alloc(100), 'p.png')).json();
      const jpeg = (await upload('image/jpeg', Buffer.alloc(100), 'p.jpg')).json();
      const error = async (body: unknown) => {
        const response = await post(body);
        expect(response.statusCode).toBeGreaterThanOrEqual(400);
        return response.json().error as string;
      };
      expect(await error({ kind: 'post', text: 'hi', networks: ['youtube'] })).toBe('YouTube не принимает «Пост»');
      expect(await error({ kind: 'video', title: 'T', networks: ['tiktok'], mediaId: video.id })).toBe('TikTok не принимает «Видео»');
      expect(await error({ kind: 'video', title: 'T', networks: ['youtube'] })).toContain('нужен видеофайл');
      expect(await error({ kind: 'video', networks: ['youtube'], mediaId: video.id })).toBe('YouTube: нужно название');
      expect(await error({ kind: 'short', networks: ['tiktok'], mediaId: video.id })).toBe('TikTok: выберите, кто увидит видео');
      // Branded content can't be private
      expect(await error({ kind: 'short', networks: ['tiktok'], mediaId: video.id, options: { tiktokPrivacy: 'SELF_ONLY', tiktokBrandContent: true } })).toContain(
        'брендированный контент'
      );
      expect(await error({ kind: 'post', text: 'hi', networks: ['instagram'] })).toBe('Instagram: к посту нужно фото');
      expect(await error({ kind: 'post', text: 'hi', networks: ['instagram'], mediaId: png.id })).toContain('только JPEG');
      expect(await error({ kind: 'post', text: 'x'.repeat(1100), networks: ['telegram'], mediaId: jpeg.id })).toContain('1024');
      expect(await error({ kind: 'post', networks: ['telegram'] })).toContain('Пустой пост');
      expect(await error({ kind: 'video', title: 'T', networks: ['youtube'], mediaId: video.id, coverId: video.id })).toContain('Обложка');
      // A short's cover is Instagram Reels' only, in JPEG
      expect(await error({ kind: 'short', networks: ['vk'], mediaId: video.id, coverId: jpeg.id })).toContain('только для Instagram Reels');
      expect(await error({ kind: 'short', networks: ['instagram'], mediaId: video.id, coverId: png.id })).toContain('только JPEG');
      expect(await error({ kind: 'post', text: 'hi', networks: ['telegram'], coverId: jpeg.id })).toContain('Обложка');
      // A video over the Bot API's 50 MB
      db.prepare('UPDATE social_media SET size = ? WHERE id = ?').run(60 * 1024 * 1024, video.id);
      expect(await error({ kind: 'video', title: 'T', networks: ['youtube', 'telegram'], mediaId: video.id })).toContain('50 МБ');
      db.prepare('DELETE FROM social_accounts WHERE network = ?').run('vk');
      expect(await error({ kind: 'post', text: 'hi', networks: ['vk'] })).toBe('ВКонтакте не подключён');
    } finally {
      await close();
    }
  });
});

describe('social: publishing', () => {
  it('uploads a video to YouTube in chunks, and to Telegram and VK with its title', async () => {
    let chunk = 0;
    const fake = fakeFetch((url, init) => {
      if (url.startsWith(`${YT_UPLOAD}/videos?uploadType=resumable`)) return { headers: { Location: 'https://upload.example/session' } };
      if (url === 'https://upload.example/session') {
        chunk++;
        return chunk === 1 ? { status: 308, headers: { Range: 'bytes=0-8388607' } } : { body: { id: 'vid1' } };
      }
      if (url.startsWith(`${YT_UPLOAD}/thumbnails/set`)) return { status: 403, body: { error: { message: 'The user must be verified' } } };
      if (url === `${TG}/sendVideo`) return tgOk({ message_id: 7, chat: { username: 'checkblade' } });
      if (url === `${VK}/video.save`) return vkOk({ upload_url: 'https://vk-upload.example/v', video_id: 2, owner_id: -42 });
      if (url === 'https://vk-upload.example/v') return { body: { video_id: 2 } };
      if (url === `${VK}/wall.post`) return vkOk({ post_id: 9 });
      return { status: 404, body: { url, method: init.method } };
    });
    const { upload, post, posts, settings, db, close } = await setup(fake, ['youtube', 'telegram', 'vk']);
    try {
      const video = (await upload('video/mp4', Buffer.alloc(9 * 1024 * 1024, 7), 'game.mp4', { 'x-media-width': '1920', 'x-media-height': '1080', 'x-media-duration': '61' })).json();
      const cover = (await upload('image/jpeg', Buffer.alloc(50), 'cover.jpg')).json();
      const created = await post({
        kind: 'video',
        title: 'Оперная партия Морфи',
        text: 'Разбор с анимацией',
        mediaId: video.id,
        coverId: cover.id,
        networks: ['youtube', 'telegram', 'vk'],
        options: { youtubePrivacy: 'unlisted' },
        publishAt: Date.now() + HOUR,
      });
      expect(created.statusCode).toBe(200);
      expect(await publishDue(db, settings)).toBe(0);
      expect(await publishDue(db, settings, Date.now() + 2 * HOUR)).toBe(3);

      const [result] = await posts();
      expect(result.targets.youtube).toMatchObject({ status: 'published', url: 'https://www.youtube.com/watch?v=vid1', externalId: 'vid1' });
      expect(result.targets.youtube.warning).toContain('обложка не установлена');
      expect(result.targets.telegram).toMatchObject({ status: 'published', url: 'https://t.me/checkblade/7' });
      expect(result.targets.vk).toMatchObject({ status: 'published', url: 'https://vk.com/wall-42_9' });

      const start = fake.calls.find((c) => c.url.startsWith(`${YT_UPLOAD}/videos`))!;
      expect(JSON.parse(String(start.init.body))).toMatchObject({ snippet: { title: 'Оперная партия Морфи', description: 'Разбор с анимацией' }, status: { privacyStatus: 'unlisted' } });
      const puts = fake.calls.filter((c) => c.url === 'https://upload.example/session');
      expect(puts.map((c) => (c.init.headers as Record<string, string>)['Content-Range'])).toEqual([`bytes 0-8388607/${9 * 1024 * 1024}`, `bytes 8388608-9437183/${9 * 1024 * 1024}`]);

      const tg = fake.calls.find((c) => c.url === `${TG}/sendVideo`)!.init.body as FormData;
      expect(tg.get('caption')).toBe('Оперная партия Морфи\n\nРазбор с анимацией');
      expect(tg.get('width')).toBe('1920');
      expect(tg.get('duration')).toBe('61');
      expect(tg.get('cover')).toBe('attach://cover');
      const vkVideo = new URLSearchParams(String(fake.calls.find((c) => c.url === `${VK}/video.save`)!.init.body));
      expect(vkVideo.get('name')).toBe('Оперная партия Морфи');
      const wall = new URLSearchParams(String(fake.calls.find((c) => c.url === `${VK}/wall.post`)!.init.body));
      expect(wall.get('attachments')).toBe('video-42_2');
    } finally {
      await close();
    }
  });

  it('posts a short to TikTok and follows it until TikTok has published it; YouTube gets #Shorts', async () => {
    let checks = 0;
    const fake = fakeFetch((url) => {
      if (url === `${TIKTOK}/post/publish/creator_info/query/`) {
        return {
          body: {
            data: { creator_nickname: 'Checkblade', creator_username: 'checkblade', privacy_level_options: ['SELF_ONLY'], comment_disabled: false, duet_disabled: true, stitch_disabled: false, max_video_post_duration_sec: 600 },
            error: { code: 'ok' },
          },
        };
      }
      if (url === `${TIKTOK}/post/publish/video/init/`) return { body: { data: { publish_id: 'p1', upload_url: 'https://upload.tiktok.example/u1' }, error: { code: 'ok' } } };
      if (url === 'https://upload.tiktok.example/u1') return { status: 201 };
      if (url === `${TIKTOK}/post/publish/status/fetch/`) {
        checks++;
        return { body: { data: checks === 1 ? { status: 'PROCESSING_UPLOAD' } : { status: 'PUBLISH_COMPLETE', publicaly_available_post_id: [7311] }, error: { code: 'ok' } } };
      }
      if (url.startsWith(`${YT_UPLOAD}/videos`)) return { headers: { Location: 'https://upload.example/s2' } };
      if (url === 'https://upload.example/s2') return { body: { id: 'short1' } };
      return { status: 404 };
    });
    const { upload, post, posts, settings, db, close } = await setup(fake, ['tiktok', 'youtube']);
    try {
      const video = (await upload('video/mp4', Buffer.alloc(2000), 'short.mp4', { 'x-media-duration': '30' })).json();
      const response = await post({ kind: 'short', title: 'Зевок 9...b5', text: 'Разберите свою партию', mediaId: video.id, networks: ['tiktok', 'youtube'], options: { tiktokPrivacy: 'SELF_ONLY', tiktokBrandOrganic: true } });
      expect(response.statusCode).toBe(200);
      let [result] = await posts();
      expect(result.targets.tiktok).toMatchObject({ status: 'processing', ref: 'p1' });
      expect(result.targets.tiktok.warning).toContain('только вам');
      expect(result.targets.youtube).toMatchObject({ status: 'published', url: 'https://www.youtube.com/shorts/short1' });
      const start = fake.calls.find((c) => c.url.startsWith(`${YT_UPLOAD}/videos`))!;
      expect(JSON.parse(String(start.init.body)).snippet.title).toBe('Зевок 9...b5 #Shorts');
      const init = JSON.parse(String(fake.calls.find((c) => c.url.endsWith('/video/init/'))!.init.body));
      expect(init).toMatchObject({
        post_info: { title: 'Зевок 9...b5\n\nРазберите свою партию', privacy_level: 'SELF_ONLY', disable_duet: true, brand_organic_toggle: true, brand_content_toggle: false },
        source_info: { source: 'FILE_UPLOAD', video_size: 2000, chunk_size: 2000, total_chunk_count: 1 },
      });

      // creator_info is a POST without a body, as TikTok's docs send it
      expect(fake.calls.find((c) => c.url.endsWith('/creator_info/query/'))!.init).toMatchObject({ method: 'POST', body: undefined });
      // The first run already checked once (still uploading); the next one sees it published
      expect(checks).toBe(1);
      await publishDue(db, settings);
      [result] = await posts();
      expect(result.targets.tiktok).toMatchObject({ status: 'published', url: 'https://www.tiktok.com/@checkblade/video/7311', externalId: '7311' });
    } finally {
      await close();
    }
  });

  it('a Reel gets its cover from a signed link; Telegram leaves a short without it', async () => {
    const fake = fakeFetch((url, init) => {
      if (url === `${IG}/1789/media` && init.method === 'POST') return { body: { id: 'c2' } };
      if (url.startsWith(`${IG}/c2?`)) return { body: { status_code: 'FINISHED' } };
      if (url === `${IG}/1789/media_publish`) return { body: { id: 'm2' } };
      if (url.startsWith(`${IG}/m2?`)) return { body: { permalink: 'https://www.instagram.com/reel/r2/' } };
      if (url === `${TG}/sendVideo`) return tgOk({ message_id: 8, chat: { username: 'checkblade' } });
      return { status: 404 };
    });
    const { app, upload, post, posts, settings, db, close } = await setup(fake, ['instagram', 'telegram']);
    try {
      const video = (await upload('video/mp4', Buffer.from('mp4'), 'reel.mp4')).json();
      const cover = (await upload('image/jpeg', Buffer.from('cover-bytes'), 'cover.jpg')).json();
      expect((await post({ kind: 'short', title: 'Ход', mediaId: video.id, coverId: cover.id, networks: ['instagram', 'telegram'] })).statusCode).toBe(200);
      await publishDue(db, settings);
      const [result] = await posts();
      expect(result.cover.id).toBe(cover.id);
      expect(result.targets.instagram).toMatchObject({ status: 'published', url: 'https://www.instagram.com/reel/r2/' });

      const created = new URLSearchParams(String(fake.calls.find((c) => c.url === `${IG}/1789/media`)!.init.body));
      expect(created.get('media_type')).toBe('REELS');
      const link = new URL(created.get('cover_url')!);
      const served = await app.inject({ method: 'GET', url: `${link.pathname}${link.search}` });
      expect(served.body).toBe('cover-bytes');

      const sent = fake.calls.find((c) => c.url === `${TG}/sendVideo`)!.init.body as FormData;
      expect(sent.get('cover')).toBeNull();
    } finally {
      await close();
    }
  });

  it('publishes to Instagram from a signed public link, which only works signed and in time', async () => {
    const fake = fakeFetch((url, init) => {
      if (url === `${IG}/1789/media` && init.method === 'POST') return { body: { id: 'c1' } };
      if (url.startsWith(`${IG}/c1?`)) return { body: { status_code: 'FINISHED' } };
      if (url === `${IG}/1789/media_publish`) return { body: { id: 'm1' } };
      if (url.startsWith(`${IG}/m1?`)) return { body: { permalink: 'https://www.instagram.com/p/abc/' } };
      return { status: 404 };
    });
    const { app, upload, post, posts, settings, db, close } = await setup(fake, ['instagram']);
    try {
      const photo = (await upload('image/jpeg', Buffer.from('jpeg-bytes'), 'move.jpg')).json();
      expect((await post({ kind: 'post', text: 'Ход дня', mediaId: photo.id, networks: ['instagram'] })).statusCode).toBe(200);
      await publishDue(db, settings);
      const [result] = await posts();
      expect(result.targets.instagram).toMatchObject({ status: 'published', url: 'https://www.instagram.com/p/abc/', externalId: 'm1' });

      const created = new URLSearchParams(String(fake.calls.find((c) => c.url === `${IG}/1789/media`)!.init.body));
      expect(created.get('caption')).toBe('Ход дня');
      const link = new URL(created.get('image_url')!);
      expect(link.origin).toBe('https://admin.example.test');
      const path = `${link.pathname}${link.search}`;
      const ok = await app.inject({ method: 'GET', url: path });
      expect(ok.statusCode).toBe(200);
      expect(ok.body).toBe('jpeg-bytes');
      expect((await app.inject({ method: 'GET', url: path.replace(/sig=[^&]+/, 'sig=forged') })).statusCode).toBe(403);
      const expired = new URL(publicMediaUrl(settings.publicUrl, settings.secret, photo, Date.now() - 2 * HOUR));
      expect((await app.inject({ method: 'GET', url: `${expired.pathname}${expired.search}` })).statusCode).toBe(403);
    } finally {
      await close();
    }
  });

  it('keeps going when one network fails, retries only that one, and fails processing after two hours', async () => {
    let vkDown = true;
    const fake = fakeFetch((url) => {
      if (url === `${TG}/sendMessage`) return tgOk({ message_id: 5, chat: { username: 'checkblade' } });
      if (url === `${VK}/wall.post`) return vkDown ? { body: { error: { error_code: 15, error_msg: 'Access denied' } } } : vkOk({ post_id: 3 });
      if (url === `${IG}/1789/media`) return { body: { id: 'c9' } };
      if (url.startsWith(`${IG}/c9?`)) return { body: { status_code: 'IN_PROGRESS' } };
      return { status: 404 };
    });
    const { app, cookie, upload, post, posts, settings, db, close } = await setup(fake, ['telegram', 'vk', 'instagram']);
    try {
      expect((await post({ kind: 'post', text: 'Новое на сайте', networks: ['telegram', 'vk'] })).statusCode).toBe(200);
      await publishDue(db, settings);
      let [result] = await posts();
      expect(result.targets.telegram.status).toBe('published');
      expect(result.targets.vk).toMatchObject({ status: 'failed', error: expect.stringContaining('нет прав') });
      const deleted = await app.inject({ method: 'DELETE', url: `/api/admin/social/posts/${result.id}`, headers: { cookie } });
      expect(deleted.statusCode).toBe(409);

      vkDown = false;
      const retry = await app.inject({ method: 'POST', url: `/api/admin/social/posts/${result.id}/retry`, headers: { cookie } });
      expect(retry.statusCode).toBe(200);
      await idle();
      [result] = await posts();
      expect(result.targets.vk).toMatchObject({ status: 'published', url: 'https://vk.com/wall-42_3' });
      expect(fake.calls.filter((c) => c.url === `${TG}/sendMessage`)).toHaveLength(1);

      const photo = (await upload('image/jpeg', Buffer.from('x'), 'a.jpg')).json();
      await post({ kind: 'post', text: 'Медленно', mediaId: photo.id, networks: ['instagram'] });
      await publishDue(db, settings);
      await publishDue(db, settings, Date.now() + 3 * HOUR);
      [result] = await posts();
      expect(result.targets.instagram).toMatchObject({ status: 'failed', error: expect.stringContaining('за 2 часа') });
    } finally {
      await close();
    }
  });

  it("names TikTok's failed request and its log_id", async () => {
    const fake = fakeFetch((url) =>
      url === `${TIKTOK}/post/publish/creator_info/query/`
        ? { status: 400, body: { data: {}, error: { code: 'invalid_params', message: 'The request parameters are malformed.', log_id: 'LOG123' } } }
        : { status: 404 }
    );
    const { app, cookie, close } = await setup(fake, ['tiktok']);
    try {
      const response = await app.inject({ method: 'GET', url: '/api/admin/social/tiktok/creator', headers: { cookie } });
      expect(response.statusCode).toBe(502);
      expect(response.json().error).toBe('TikTok: The request parameters are malformed. (creator_info/query, invalid_params, log_id LOG123)');
    } finally {
      await close();
    }
  });

  it('deletes a publication that has not gone out', async () => {
    const { app, cookie, post, posts, close } = await setup(fakeFetch(() => ({ status: 404 })), ['telegram']);
    try {
      const created = (await post({ kind: 'post', text: 'Позже', networks: ['telegram'], publishAt: Date.now() + HOUR })).json();
      expect((await app.inject({ method: 'DELETE', url: `/api/admin/social/posts/${created.id}`, headers: { cookie } })).statusCode).toBe(200);
      expect(await posts()).toEqual([]);
    } finally {
      await close();
    }
  });
});

describe('social: profiles and statistics', () => {
  it('edits the Telegram and VK profiles', async () => {
    const fake = fakeFetch((url) => {
      if (url === `${TG}/getChat`) return tgOk({ id: -1001, title: 'Checkblade', description: 'old', username: 'checkblade', type: 'channel' });
      if (url === `${TG}/getChatMemberCount`) return tgOk(120);
      if (url === `${TG}/setChatDescription`) return tgOk(true);
      if (url === `${VK}/groups.getById`) return vkOk({ groups: [{ id: 42, name: 'Checkblade', screen_name: 'checkblade', members_count: 80 }] });
      if (url === `${VK}/groups.edit`) return vkOk(1);
      return { status: 404 };
    });
    const { app, cookie, close } = await setup(fake, ['telegram', 'vk']);
    try {
      const tg = await app.inject({ method: 'PUT', url: '/api/admin/social/profile/telegram', headers: { cookie }, payload: { title: 'Checkblade', description: 'new' } });
      expect(tg.statusCode).toBe(200);
      expect(fake.calls.some((c) => c.url === `${TG}/setChatTitle`)).toBe(false);
      expect(fake.calls.some((c) => c.url === `${TG}/setChatDescription`)).toBe(true);
      const vk = await app.inject({ method: 'PUT', url: '/api/admin/social/profile/vk', headers: { cookie }, payload: { website: 'not a url' } });
      expect(vk.statusCode).toBe(400);
    } finally {
      await close();
    }
  });

  it('YouTube cards: the channel’s views and the likes of the videos published from here', async () => {
    const fake = fakeFetch((url) => {
      if (url.startsWith(`${YT_UPLOAD}/videos`)) return { headers: { Location: 'https://upload.example/s3' } };
      if (url === 'https://upload.example/s3') return { body: { id: 'v9' } };
      if (url.startsWith('https://www.googleapis.com/youtube/v3/channels')) {
        return { body: { items: [{ id: 'UC1', snippet: { title: 'Checkblade' }, statistics: { subscriberCount: '15', viewCount: '900', videoCount: '3' } }] } };
      }
      if (url.startsWith('https://www.googleapis.com/youtube/v3/videos?part=statistics&id=v9')) {
        return { body: { items: [{ id: 'v9', statistics: { viewCount: '400', likeCount: '20', commentCount: '4' } }] } };
      }
      return { status: 404 };
    });
    const { app, cookie, upload, post, settings, db, close } = await setup(fake, ['youtube']);
    try {
      const video = (await upload('video/mp4', Buffer.alloc(10), 'v.mp4')).json();
      await post({ kind: 'video', title: 'Разбор', mediaId: video.id, networks: ['youtube'] });
      await publishDue(db, settings);
      // The cards' history: YouTube's views are the channel's, its likes those of the videos published from here
      const history = (await app.inject({ method: 'GET', url: '/api/admin/social/history?days=30', headers: { cookie } })).json();
      expect(history).toEqual({ youtube: { byDay: [{ date: new Date().toISOString().slice(0, 10), followers: 15, views: 900, likes: 20 }] } });
    } finally {
      await close();
    }
  });

  it('cards: every published post counts, in batches, and failing views or likes keep the followers', async () => {
    let refuse = false;
    const fake = fakeFetch((url, init) => {
      if (url.startsWith(`${TIKTOK}/user/info/`)) return { body: { data: { user: { open_id: 'open1', follower_count: 70, likes_count: 900 } }, error: { code: 'ok' } } };
      if (url.startsWith(`${TIKTOK}/video/query/`)) {
        if (refuse) return { body: { error: { code: 'scope_not_authorized', message: 'no' } }, status: 401 };
        const ids = (JSON.parse(String(init.body)) as { filters: { video_ids: string[] } }).filters.video_ids;
        return { body: { data: { videos: ids.map((id) => ({ id, view_count: 10 })) }, error: { code: 'ok' } } };
      }
      return { status: 404 };
    });
    const { app, cookie, db, close } = await setup(fake, ['tiktok']);
    try {
      const insert = db.prepare("INSERT INTO social_posts (kind, title, text, options, publish_at, targets, created_at) VALUES ('short', '', '', '{}', ?, ?, ?)");
      for (let i = 0; i < 25; i++) insert.run(i, JSON.stringify({ tiktok: { status: 'published', externalId: `v${i}`, at: i } }), i);
      const today = new Date().toISOString().slice(0, 10);
      const history = (await app.inject({ method: 'GET', url: '/api/admin/social/history', headers: { cookie } })).json();
      expect(history.tiktok.byDay).toEqual([{ date: today, followers: 70, views: 250, likes: 900 }]);
      expect(fake.calls.filter((c) => c.url.startsWith(`${TIKTOK}/video/query/`))).toHaveLength(2);

      refuse = true;
      db.prepare('DELETE FROM social_snapshots').run();
      const again = (await app.inject({ method: 'GET', url: '/api/admin/social/history', headers: { cookie } })).json();
      expect(again.tiktok).toEqual({ byDay: [{ date: today, followers: 70, views: null, likes: 900 }] });
    } finally {
      await close();
    }
  });
});
