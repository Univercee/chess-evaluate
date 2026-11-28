import { afterEach, describe, expect, it } from 'vitest';
import { login, makeApp, PASSWORD, USER } from './helpers.js';

let close: (() => Promise<void>) | undefined;
afterEach(async () => {
  await close?.();
  close = undefined;
});

async function setup() {
  const made = await makeApp();
  close = made.close;
  return made.app;
}

describe('login and sessions', () => {
  it('rejects a wrong password with a Russian message, and a wrong user name', async () => {
    const app = await setup();
    const wrongPassword = await app.inject({ method: 'POST', url: '/api/admin/login', payload: { username: USER, password: 'nope' } });
    expect(wrongPassword.statusCode).toBe(401);
    expect(wrongPassword.json().error).toBe('Неверный логин или пароль');
    const wrongUser = await app.inject({ method: 'POST', url: '/api/admin/login', payload: { username: 'root', password: PASSWORD } });
    expect(wrongUser.statusCode).toBe(401);
  });

  it('sets an HttpOnly, SameSite=Strict, Secure session cookie', async () => {
    const app = await setup();
    const response = await app.inject({ method: 'POST', url: '/api/admin/login', payload: { username: USER, password: PASSWORD } });
    expect(response.statusCode).toBe(200);
    const header = String(response.headers['set-cookie']);
    expect(header).toMatch(/^session=/);
    expect(header).toContain('HttpOnly');
    expect(header).toContain('SameSite=Strict');
    expect(header).toContain('Secure');
  });

  it('allows at most 5 login attempts a minute', async () => {
    const app = await setup();
    const attempt = () => app.inject({ method: 'POST', url: '/api/admin/login', payload: { username: USER, password: 'nope' } });
    for (let i = 0; i < 5; i++) expect((await attempt()).statusCode).toBe(401);
    expect((await attempt()).statusCode).toBe(429);
  });

  it('a session opens the admin API; logout closes it', async () => {
    const app = await setup();
    const cookie = await login(app);
    const me = await app.inject({ method: 'GET', url: '/api/admin/me', headers: { cookie } });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toEqual({ user: USER, siteUrl: 'https://chess.example.test', publishing: false, metrikaApi: false });

    expect((await app.inject({ method: 'POST', url: '/api/admin/logout', headers: { cookie } })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/admin/me', headers: { cookie } })).statusCode).toBe(401);
  });

  it('every admin endpoint needs a session', async () => {
    const app = await setup();
    for (const [method, url] of [
      ['GET', '/api/admin/me'],
      ['GET', '/api/admin/seo'],
      ['PUT', '/api/admin/seo'],
      ['POST', '/api/admin/publish'],
      ['GET', '/api/admin/deploys'],
      ['GET', '/api/admin/stats'],
      ['POST', '/api/admin/metrika/goals'],
    ] as const) {
      const response = await app.inject({ method, url, headers: { cookie: 'session=forged' } });
      expect(response.statusCode, `${method} ${url}`).toBe(401);
    }
  });
});

describe('public endpoints and the admin panel', () => {
  it('health and the SEO settings need no session', async () => {
    const app = await setup();
    expect((await app.inject({ method: 'GET', url: '/health' })).json()).toEqual({ ok: true });
    const seo = await app.inject({ method: 'GET', url: '/api/seo' });
    expect(seo.statusCode).toBe(200);
    expect(seo.headers['cache-control']).toBe('no-store');
    expect(seo.json().pages.home.en.title).toBeTruthy();
  });

  it('serves the admin panel for any page path, JSON 404 under /api/', async () => {
    const made = await makeApp({}, { adminPage: true });
    close = made.close;
    const page = await made.app.inject({ method: 'GET', url: '/stats' });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('admin panel');
    const api = await made.app.inject({ method: 'GET', url: '/api/nothing' });
    expect(api.statusCode).toBe(404);
    expect(api.json()).toEqual({ error: 'Не найдено' });
  });
});
