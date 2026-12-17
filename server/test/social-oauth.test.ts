import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { socialBase } from '../src/app.js';
import { getAccount, saveAccount } from '../src/social/accounts.js';
import { idle } from '../src/social/posts.js';
import { resolveSettings, updateSettings } from '../src/social/settings.js';
import { fakeFetch, login, makeApp } from './helpers.js';

/** The apps' keys, as typed into the panel */
const KEYS = {
  apps: {
    youtube: { id: 'google-id', secret: 'google-secret' },
    tiktok: { id: 'tiktok-key', secret: 'tiktok-secret' },
    instagram: { id: '4222', secret: 'meta-secret', config: '987654' },
  },
};
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const CHANNELS = 'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true';
const CHANNEL = { items: [{ id: 'UC1', snippet: { title: 'Checkblade', customUrl: '@checkblade', thumbnails: { default: { url: 'https://yt.example/a.jpg' } } } }] };

afterEach(() => vi.unstubAllGlobals());

async function setup(fake: ReturnType<typeof fakeFetch>, keys: object | null = KEYS) {
  vi.stubGlobal('fetch', fake.fetch);
  const made = await makeApp();
  const cookie = await login(made.app);
  const base = socialBase(made.config);
  if (keys) updateSettings(made.db, base, keys);
  const settings = resolveSettings(made.db, base);
  const connect = async (network: string) => {
    const response = await made.app.inject({ method: 'GET', url: `/api/admin/social/connect/${network}`, headers: { cookie } });
    return { response, url: response.statusCode === 200 ? new URL(response.json().url) : null };
  };
  // The network sends the browser back here: no session cookie
  const callback = (network: string, query: Record<string, string>) =>
    made.app.inject({ method: 'GET', url: `/api/social/oauth/${network}/callback?${new URLSearchParams(query)}` });
  return { ...made, cookie, settings, connect, callback };
}

describe('social: linking accounts through OAuth', () => {
  it('says which keys are missing', async () => {
    const { connect, close } = await setup(fakeFetch(() => ({ status: 404 })), null);
    try {
      const { response } = await connect('youtube');
      expect(response.statusCode).toBe(503);
      expect(response.json().error).toBe('YouTube: задайте ключи приложения в разделе «Ключи и прокси»');
      expect((await connect('telegram')).response.statusCode).toBe(400);
    } finally {
      await close();
    }
  });

  it('links a YouTube channel: one-time state, PKCE, an offline refresh token', async () => {
    const fake = fakeFetch((url) => {
      if (url === GOOGLE_TOKEN) return { body: { access_token: 'yt-access', refresh_token: 'yt-refresh', expires_in: 3599 } };
      if (url === CHANNELS) return { body: CHANNEL };
      return { status: 404 };
    });
    const { app, db, cookie, settings, connect, callback, close } = await setup(fake);
    try {
      const { url } = await connect('youtube');
      expect(url!.origin + url!.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
      expect(url!.searchParams.get('redirect_uri')).toBe('https://admin.example.test/api/social/oauth/youtube/callback');
      expect(url!.searchParams.get('access_type')).toBe('offline');
      expect(url!.searchParams.get('scope')).toContain('youtube.upload');
      const state = url!.searchParams.get('state')!;

      const forged = await callback('youtube', { code: 'c', state: 'not-ours' });
      expect(forged.statusCode).toBe(302);
      expect(decodeURIComponent(forged.headers.location as string)).toContain('Вход устарел');

      const done = await callback('youtube', { code: 'the-code', state });
      expect(done.headers.location).toBe('/?connected=youtube#social');
      const exchange = new URLSearchParams(String(fake.calls.find((c) => c.url === GOOGLE_TOKEN)!.init.body));
      expect(exchange.get('code')).toBe('the-code');
      expect(createHash('sha256').update(exchange.get('code_verifier')!).digest('base64url')).toBe(url!.searchParams.get('code_challenge'));
      const account = getAccount(db, settings, 'youtube')!;
      expect(account).toMatchObject({ accountId: 'UC1', name: 'Checkblade', url: 'https://www.youtube.com/@checkblade', tokens: { access: 'yt-access', refresh: 'yt-refresh' } });

      // A state works once
      const again = await callback('youtube', { code: 'the-code', state });
      expect(decodeURIComponent(again.headers.location as string)).toContain('Вход устарел');
      const status = (await app.inject({ method: 'GET', url: '/api/admin/social/status', headers: { cookie } })).json();
      expect(status.networks.youtube.account).toMatchObject({ name: 'Checkblade', needsReconnect: false });
    } finally {
      await close();
    }
  });

  it('refuses an expired state and a cancelled login', async () => {
    const { db, connect, callback, close } = await setup(fakeFetch(() => ({ status: 404 })));
    try {
      const old = (await connect('tiktok')).url!.searchParams.get('state')!;
      db.prepare('UPDATE social_oauth_states SET created_at = ? WHERE state = ?').run(Date.now() - 11 * 60_000, old);
      expect(decodeURIComponent((await callback('tiktok', { code: 'c', state: old })).headers.location as string)).toContain('Вход устарел');
      const state = (await connect('tiktok')).url!.searchParams.get('state')!;
      const cancelled = await callback('tiktok', { error: 'access_denied', error_description: 'User cancelled', state });
      expect(decodeURIComponent(cancelled.headers.location as string)).toContain('вход отменён (User cancelled)');
    } finally {
      await close();
    }
  });

  it('links Instagram through Unified login (the account granted in the dialog) and TikTok with its username', async () => {
    const fake = fakeFetch((url) => {
      if (url.startsWith('https://graph.facebook.com/v27.0/oauth/access_token?')) return { body: { access_token: 'ig-system-user', token_type: 'bearer' } };
      if (url.startsWith('https://graph.facebook.com/v27.0/me/assigned_instagram_accounts?')) return { body: { data: [{ id: '1789', username: 'checkblade' }] } };
      if (url.startsWith('https://graph.facebook.com/v27.0/1789?')) return { body: { id: '1789', username: 'checkblade', profile_picture_url: 'https://ig.example/a.jpg' } };
      if (url === 'https://open.tiktokapis.com/v2/oauth/token/') {
        return { body: { access_token: 'tt-access', refresh_token: 'tt-refresh', expires_in: 86400, refresh_expires_in: 31536000, open_id: 'open1' } };
      }
      if (url.startsWith('https://open.tiktokapis.com/v2/user/info/')) return { body: { data: { user: { open_id: 'open1', display_name: 'Checkblade', username: 'checkblade' } }, error: { code: 'ok' } } };
      return { status: 404 };
    });
    const { db, settings, connect, callback, close } = await setup(fake);
    try {
      // The Facebook Login for Business dialog with the Meta app and its configuration
      const login = (await connect('instagram')).url!;
      expect(login.origin + login.pathname).toBe('https://www.facebook.com/dialog/oauth');
      expect(login.searchParams.get('client_id')).toBe('4222');
      expect(login.searchParams.get('config_id')).toBe('987654');
      expect(login.searchParams.get('redirect_uri')).toBe('https://admin.example.test/api/social/oauth/instagram/callback');
      let state = login.searchParams.get('state')!;
      expect((await callback('instagram', { code: 'abc', state })).headers.location).toBe('/?connected=instagram#social');
      const exchange = new URL(fake.calls.find((c) => c.url.startsWith('https://graph.facebook.com/v27.0/oauth/access_token?'))!.url);
      expect(exchange.searchParams.get('code')).toBe('abc');
      expect(exchange.searchParams.get('client_secret')).toBe('meta-secret');
      // The system user token: no expiry unless the configuration sets one
      expect(getAccount(db, settings, 'instagram')).toMatchObject({ accountId: '1789', name: 'checkblade', tokens: { access: 'ig-system-user' }, expiresAt: null });

      state = (await connect('tiktok')).url!.searchParams.get('state')!;
      expect((await callback('tiktok', { code: 'tt', state })).headers.location).toBe('/?connected=tiktok#social');
      expect(getAccount(db, settings, 'tiktok')).toMatchObject({ accountId: 'open1', url: 'https://www.tiktok.com/@checkblade', extra: { username: 'checkblade' } });
      // TikTok takes the form only without ";charset=UTF-8" in its type (otherwise: "malformed")
      const token = fake.calls.find((c) => c.url === 'https://open.tiktokapis.com/v2/oauth/token/')!.init;
      expect((token.headers as Record<string, string>)['Content-Type']).toBe('application/x-www-form-urlencoded');
      expect(typeof token.body).toBe('string');
      expect(new URLSearchParams(token.body as string).get('code')).toBe('tt');
    } finally {
      await close();
    }
  });

  it('says to pick the Instagram account when the login granted none', async () => {
    const fake = fakeFetch((url) => {
      if (url.startsWith('https://graph.facebook.com/v27.0/oauth/access_token?')) return { body: { access_token: 'ig-system-user' } };
      if (url.startsWith('https://graph.facebook.com/v27.0/me/assigned_instagram_accounts?')) return { body: { data: [] } };
      return { status: 404 };
    });
    const { db, settings, connect, callback, close } = await setup(fake);
    try {
      const state = (await connect('instagram')).url!.searchParams.get('state')!;
      const location = decodeURIComponent((await callback('instagram', { code: 'abc', state })).headers.location as string);
      expect(location).toContain('не выбран ни один Instagram-аккаунт');
      expect(getAccount(db, settings, 'instagram')).toBeNull();
    } finally {
      await close();
    }
  });

  it("shows TikTok's refusal of the code with the request and its log_id", async () => {
    const fake = fakeFetch((url) =>
      url === 'https://open.tiktokapis.com/v2/oauth/token/'
        ? { status: 400, body: { error: 'invalid_request', error_description: 'The request parameters are malformed.', log_id: 'LOG9' } }
        : { status: 404 }
    );
    const { connect, callback, close } = await setup(fake);
    try {
      const state = (await connect('tiktok')).url!.searchParams.get('state')!;
      const location = decodeURIComponent((await callback('tiktok', { code: 'tt', state })).headers.location as string);
      expect(location).toContain('TikTok: The request parameters are malformed. (oauth/token, invalid_request, log_id LOG9)');
    } finally {
      await close();
    }
  });

  it('refreshes a token about to expire, and asks to relink when the refresh is refused', async () => {
    let refusing = false;
    const fake = fakeFetch((url) => {
      if (url === GOOGLE_TOKEN) return refusing ? { status: 400, body: { error: 'invalid_grant' } } : { body: { access_token: 'yt-new', expires_in: 3599 } };
      if (url.startsWith('https://www.googleapis.com/youtube/v3/channels')) return { body: { items: [{ ...CHANNEL.items[0], statistics: { subscriberCount: '3' } }] } };
      if (url.startsWith('https://www.googleapis.com/youtube/v3/videos')) return { body: { items: [] } };
      return { status: 404 };
    });
    const { app, db, cookie, settings, close } = await setup(fake);
    try {
      saveAccount(db, settings, { network: 'youtube', accountId: 'UC1', name: 'Checkblade', url: null, avatar: null, tokens: { access: 'yt-old', refresh: 'yt-refresh' }, expiresAt: Date.now() + 60_000, extra: {} });
      // The cards' numbers are the first call of the day to YouTube
      const history = await app.inject({ method: 'GET', url: '/api/admin/social/history', headers: { cookie } });
      expect(history.json().youtube).toMatchObject({ byDay: [expect.objectContaining({ followers: 3 })] });
      const refresh = new URLSearchParams(String(fake.calls.find((c) => c.url === GOOGLE_TOKEN)!.init.body));
      expect(refresh.get('grant_type')).toBe('refresh_token');
      const channelCall = fake.calls.find((c) => c.url.startsWith('https://www.googleapis.com/youtube/v3/channels'))!;
      expect((channelCall.init.headers as Record<string, string>).Authorization).toBe('Bearer yt-new');
      expect(getAccount(db, settings, 'youtube')!.tokens).toEqual({ access: 'yt-new', refresh: 'yt-refresh' });

      refusing = true;
      db.prepare('UPDATE social_accounts SET expires_at = ?').run(Date.now() + 60_000);
      db.prepare('DELETE FROM social_snapshots').run();
      const refused = await app.inject({ method: 'GET', url: '/api/admin/social/history', headers: { cookie } });
      // 401 would log the admin out of the panel
      expect(refused.statusCode).toBe(200);
      expect(refused.json().youtube.error).toContain('подключите аккаунт заново');
      const status = (await app.inject({ method: 'GET', url: '/api/admin/social/status', headers: { cookie } })).json();
      expect(status.networks.youtube.account.needsReconnect).toBe(true);
      // Nothing is scheduled to an account that must be relinked
      const post = await app.inject({ method: 'POST', url: '/api/admin/social/posts', headers: { cookie }, payload: { kind: 'video', title: 'T', networks: ['youtube'] } });
      await idle();
      expect(post.statusCode).toBe(409);
    } finally {
      await close();
    }
  });

  it('a network refusing its token is not the end of the admin session', async () => {
    const fake = fakeFetch((url) =>
      url.startsWith('https://graph.facebook.com/') ? { status: 400, body: { error: { message: 'Invalid OAuth access token', code: 190 } } } : { status: 404 }
    );
    const { app, db, cookie, settings, close } = await setup(fake);
    try {
      saveAccount(db, settings, { network: 'instagram', accountId: '1784', name: 'checkblade', url: null, avatar: null, tokens: { access: 'revoked' }, expiresAt: null, extra: {} });
      const history = await app.inject({ method: 'GET', url: '/api/admin/social/history?days=90', headers: { cookie } });
      // The panel shows the login form on 401: the card shows the network's error instead
      expect(history.statusCode).toBe(200);
      expect(history.json().instagram.error).toContain('Instagram: доступ отозван или истёк, подключите аккаунт заново');
      expect((await app.inject({ method: 'GET', url: '/api/admin/me', headers: { cookie } })).statusCode).toBe(200);
    } finally {
      await close();
    }
  });
});
