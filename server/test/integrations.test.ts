import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../src/app.js';
import { GOALS } from '../src/metrika.js';
import type { SeoSettings } from '../src/seo.js';
import { fakeFetch, login, makeApp } from './helpers.js';

const defaults: SeoSettings = JSON.parse(readFileSync(new URL('../../seo.defaults.json', import.meta.url), 'utf8'));

let close: (() => Promise<void>) | undefined;
afterEach(async () => {
  vi.unstubAllGlobals();
  await close?.();
  close = undefined;
});

async function setup(overrides: Partial<AppConfig> = {}) {
  const made = await makeApp(overrides);
  close = made.close;
  return { ...made, cookie: await login(made.app) };
}

describe('publishing (GitHub Actions)', () => {
  it('without a token: a clear error, no request', async () => {
    const { app, cookie } = await setup();
    const { fetch, calls } = fakeFetch(() => ({}));
    vi.stubGlobal('fetch', fetch);
    const response = await app.inject({ method: 'POST', url: '/api/admin/publish', headers: { cookie } });
    expect(response.statusCode).toBe(503);
    expect(response.json().error).toContain('GITHUB_TOKEN');
    expect(calls).toHaveLength(0);
  });

  it('starts the site workflow on the configured branch', async () => {
    const { app, cookie } = await setup({ GITHUB_TOKEN: 'token', GITHUB_REPO: 'owner/repo' });
    const { fetch, calls } = fakeFetch(() => ({ status: 204 }));
    vi.stubGlobal('fetch', fetch);
    const response = await app.inject({ method: 'POST', url: '/api/admin/publish', headers: { cookie } });
    expect(response.statusCode).toBe(200);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://api.github.com/repos/owner/repo/actions/workflows/deploy-site.yml/dispatches');
    expect(calls[0].init.method).toBe('POST');
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ ref: 'master' });
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer token');
  });

  it("explains GitHub's errors in Russian", async () => {
    const { app, cookie } = await setup({ GITHUB_TOKEN: 'expired', GITHUB_REPO: 'owner/repo' });
    vi.stubGlobal('fetch', fakeFetch(() => ({ status: 401, body: { message: 'Bad credentials' } })).fetch);
    const response = await app.inject({ method: 'POST', url: '/api/admin/publish', headers: { cookie } });
    expect(response.statusCode).toBe(502);
    expect(response.json().error).toBe('GitHub: токен GITHUB_TOKEN недействителен или истёк');
  });

  it('lists the latest runs', async () => {
    const { app, cookie } = await setup({ GITHUB_TOKEN: 'token', GITHUB_REPO: 'owner/repo' });
    const run = { id: 1, status: 'completed', conclusion: 'success', event: 'push', created_at: '2026-11-28T10:00:00Z', html_url: 'https://x' };
    vi.stubGlobal('fetch', fakeFetch(() => ({ body: { workflow_runs: [run] } })).fetch);
    const response = await app.inject({ method: 'GET', url: '/api/admin/deploys', headers: { cookie } });
    expect(response.json()).toEqual([
      { id: 1, status: 'completed', conclusion: 'success', event: 'push', createdAt: '2026-11-28T10:00:00Z', url: 'https://x' },
    ]);
  });
});

describe('Yandex Metrica', () => {
  /** Saves a counter number in the SEO settings */
  async function withCounter(overrides: Partial<AppConfig> = { YANDEX_METRIKA_TOKEN: 'ya-token' }) {
    const made = await setup(overrides);
    const settings = { ...structuredClone(defaults), metrika: '12345' };
    await made.app.inject({ method: 'PUT', url: '/api/admin/seo', headers: { cookie: made.cookie }, payload: settings });
    return made;
  }

  /** The counter has the "import" goal already */
  const metrikaApi = () =>
    fakeFetch((url, init) => {
      if (url.includes('/management/v1/counter/12345/goals')) {
        return init.method === 'POST'
          ? { body: { goal: {} } }
          : { body: { goals: [{ id: 7, name: 'Импорт', type: 'action', conditions: [{ type: 'exact', url: 'import' }] }] } };
      }
      if (url.includes('/stat/v1/data')) return { body: { data: [{ dimensions: [{ name: '2026-11-27' }], metrics: [3, 2, 5] }], totals: [3, 2, 5] } };
      return { status: 404 };
    });

  it('needs a counter number', async () => {
    const { app, cookie } = await setup({ YANDEX_METRIKA_TOKEN: 'ya-token' });
    const response = await app.inject({ method: 'GET', url: '/api/admin/stats', headers: { cookie } });
    expect(response.statusCode).toBe(409);
    expect(response.json().error).toContain('счётчика');
  });

  it('statistics, cached for repeated requests', async () => {
    const { app, cookie } = await withCounter();
    const { fetch, calls } = metrikaApi();
    vi.stubGlobal('fetch', fetch);
    const first = await app.inject({ method: 'GET', url: '/api/admin/stats?days=7', headers: { cookie } });
    expect(first.statusCode).toBe(200);
    const stats = first.json();
    expect(stats.totals).toEqual({ visits: 3, users: 2, pageviews: 5 });
    expect(stats.byDay).toEqual([{ date: '2026-11-27', visits: 3, users: 2, pageviews: 5 }]);
    expect(stats.goals.find((g: { id: string }) => g.id === 'import').reaches).toBe(3);
    expect(calls[0].init.headers).toMatchObject({ Authorization: 'OAuth ya-token' });

    const requests = calls.length;
    await app.inject({ method: 'GET', url: '/api/admin/stats?days=7', headers: { cookie } });
    expect(calls.length).toBe(requests);
    // "Refresh" goes to the API again
    await app.inject({ method: 'GET', url: '/api/admin/stats?days=7&refresh=1', headers: { cookie } });
    expect(calls.length).toBeGreaterThan(requests);
  });

  it('rejects an unknown period', async () => {
    const { app, cookie } = await withCounter();
    expect((await app.inject({ method: 'GET', url: '/api/admin/stats?days=5', headers: { cookie } })).statusCode).toBe(400);
  });

  it('creates only the goals the counter lacks', async () => {
    const { app, cookie } = await withCounter();
    const { fetch, calls } = metrikaApi();
    vi.stubGlobal('fetch', fetch);
    const response = await app.inject({ method: 'POST', url: '/api/admin/metrika/goals', headers: { cookie } });
    const created: string[] = response.json().created;
    expect(created).toEqual(GOALS.map((g) => g.id).filter((id) => id !== 'import'));
    const posts = calls.filter((call) => call.init.method === 'POST');
    expect(posts).toHaveLength(created.length);
    expect(JSON.parse(String(posts[0].init.body)).goal).toMatchObject({ type: 'action', conditions: [{ type: 'exact', url: created[0] }] });
  });

  it('without a token: a clear error', async () => {
    const { app, cookie } = await withCounter({});
    const response = await app.inject({ method: 'GET', url: '/api/admin/stats', headers: { cookie } });
    expect(response.statusCode).toBe(503);
    expect(response.json().error).toContain('YANDEX_METRIKA_TOKEN');
  });
});
