import { afterEach, describe, expect, it, vi } from 'vitest';
import { socialBase } from '../src/app.js';
import { resolveSettings } from '../src/social/settings.js';
import { fakeFetch, login, makeApp } from './helpers.js';

afterEach(() => vi.unstubAllGlobals());

const PROXY = 'http://checkblade:proxy-password-0123456789@203.0.113.20:8888';

describe('social: app keys and the proxy, set in the panel', () => {
  it('stores secrets encrypted, never sends them back, and logs each change', async () => {
    vi.stubGlobal('fetch', fakeFetch(() => ({ status: 404 })).fetch);
    const { app, db, config, close } = await makeApp();
    const cookie = await login(app);
    const put = (payload: object) => app.inject({ method: 'PUT', url: '/api/admin/social/settings', headers: { cookie }, payload });
    try {
      let view = (await app.inject({ method: 'GET', url: '/api/admin/social/settings', headers: { cookie } })).json();
      expect(view).toMatchObject({
        canStore: true,
        apps: { youtube: { id: '', secret: null } },
        proxy: { set: false, networks: ['youtube', 'tiktok', 'instagram', 'telegram'] },
        redirectUris: { tiktok: 'https://admin.example.test/api/social/oauth/tiktok/callback' },
      });

      const saved = await put({ apps: { youtube: { id: 'google-id', secret: 'google-secret-abcd' } }, proxy: { url: PROXY, networks: ['instagram', 'youtube'] } });
      expect(saved.statusCode).toBe(200);
      view = saved.json();
      expect(view.apps.youtube).toEqual({ id: 'google-id', secret: '…abcd' });
      expect(view.proxy).toEqual({ set: true, name: '203.0.113.20:8888', networks: ['youtube', 'instagram'] });
      expect(JSON.stringify(view)).not.toContain('google-secret');
      expect(JSON.stringify(view)).not.toContain('proxy-password');
      const row = (db.prepare("SELECT json FROM settings WHERE key = 'social'").get() as { json: string }).json;
      expect(row).toContain('google-id');
      expect(row).not.toContain('google-secret');
      expect(row).not.toContain('proxy-password');

      const settings = resolveSettings(db, socialBase(config));
      expect(settings.google).toEqual({ clientId: 'google-id', clientSecret: 'google-secret-abcd' });
      expect(settings.proxyUrl).toBe(PROXY);

      // Absent keeps a secret, '' removes it
      view = (await put({ apps: { youtube: { id: 'google-id-2' } } })).json();
      expect(view.apps.youtube).toEqual({ id: 'google-id-2', secret: '…abcd' });
      view = (await put({ apps: { youtube: { secret: '' } }, proxy: { url: '' } })).json();
      expect(view.apps.youtube.secret).toBeNull();
      expect(view.proxy.set).toBe(false);

      expect(view.log.map((e: { text: string }) => e.text)).toEqual([
        'YouTube (Google): секрет приложения удалён',
        'Прокси: отключён',
        'YouTube (Google): id приложения изменён',
        'YouTube (Google): id приложения изменён',
        'YouTube (Google): секрет приложения изменён',
        'Прокси: адрес изменён (203.0.113.20:8888)',
        'Прокси: через него YouTube, Instagram',
      ]);

      const bad = await put({ proxy: { url: 'socks5://somewhere:1080' } });
      expect(bad.statusCode).toBe(400);
      expect(bad.json().issues[0].message).toContain('http://user:password@host:port');
    } finally {
      await close();
    }
  });

  it('refuses to store secrets without SOCIAL_SECRET', async () => {
    const { app, close } = await makeApp({ SOCIAL_SECRET: '' });
    const cookie = await login(app);
    try {
      const response = await app.inject({ method: 'PUT', url: '/api/admin/social/settings', headers: { cookie }, payload: { apps: { tiktok: { secret: 'x' } } } });
      expect(response.statusCode).toBe(503);
      expect(response.json().error).toContain('SOCIAL_SECRET');
      const status = (await app.inject({ method: 'GET', url: '/api/admin/social/status', headers: { cookie } })).json();
      expect(status.networks.telegram.missing).toBe('SOCIAL_SECRET в .env сервера');
    } finally {
      await close();
    }
  });
});
