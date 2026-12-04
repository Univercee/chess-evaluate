import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { putSetting } from '../src/db.js';
import type { SeoSettings } from '../src/seo.js';
import { login, makeApp } from './helpers.js';

const defaults: SeoSettings = JSON.parse(readFileSync(new URL('../../seo.defaults.json', import.meta.url), 'utf8'));

let close: (() => Promise<void>) | undefined;
afterEach(async () => {
  await close?.();
  close = undefined;
});

async function setup() {
  const made = await makeApp();
  close = made.close;
  return { ...made, cookie: await login(made.app) };
}

describe('SEO settings', () => {
  it('starts from seo.defaults.json', async () => {
    const { app, cookie } = await setup();
    const response = await app.inject({ method: 'GET', url: '/api/admin/seo', headers: { cookie } });
    expect(response.json()).toEqual({ settings: defaults, updatedAt: null });
  });

  it('saves valid settings, which the public endpoint then serves', async () => {
    const { app, cookie } = await setup();
    const changed = structuredClone(defaults);
    changed.pages.home.ru.heading = 'Новый заголовок';
    changed.metrika = '12345';
    const saved = await app.inject({ method: 'PUT', url: '/api/admin/seo', headers: { cookie }, payload: changed });
    expect(saved.statusCode).toBe(200);
    expect(saved.json().updatedAt).toEqual(expect.any(Number));
    const published = (await app.inject({ method: 'GET', url: '/api/seo' })).json();
    expect(published.pages.home.ru.heading).toBe('Новый заголовок');
    expect(published.metrika).toBe('12345');
  });

  it('rejects invalid settings with the paths of the bad fields', async () => {
    const { app, cookie } = await setup();
    const bad = structuredClone(defaults);
    bad.pages.play.zh.title = '';
    bad.verification.google = 'not a code!';
    bad.metrika = 'abc';
    const response = await app.inject({ method: 'PUT', url: '/api/admin/seo', headers: { cookie }, payload: bad });
    expect(response.statusCode).toBe(400);
    const paths = response.json().issues.map((issue: { path: string }) => issue.path);
    expect(paths).toEqual(expect.arrayContaining(['pages.play.zh.title', 'verification.google', 'metrika']));
    // Nothing was saved
    expect((await app.inject({ method: 'GET', url: '/api/seo' })).json().metrika).toBe(defaults.metrika);
  });

  it('settings saved before the landing page: their home texts move to the analysis page', async () => {
    const { app, db, cookie } = await setup();
    const { analysis: _analysis, ...pages } = structuredClone(defaults.pages);
    pages.home.en.title = 'Saved analysis title';
    putSetting(db, 'seo', { ...structuredClone(defaults), verification: { google: 'kept', yandex: '' }, pages });
    const { settings } = (await app.inject({ method: 'GET', url: '/api/admin/seo', headers: { cookie } })).json();
    expect(settings.pages.analysis.en.title).toBe('Saved analysis title');
    expect(settings.pages.home).toEqual(defaults.pages.home);
    expect(settings.verification.google).toBe('kept');
    // The public endpoint the build reads serves the same
    expect((await app.inject({ method: 'GET', url: '/api/seo' })).json().pages.analysis.en.title).toBe('Saved analysis title');
  });

  it('settings saved before a field existed get it from the defaults and keep the rest', async () => {
    const { app, db, cookie } = await setup();
    const old = structuredClone(defaults) as unknown as Record<string, unknown> & { pages: Record<string, Record<string, Record<string, string>>> };
    for (const page of Object.values(old.pages)) {
      for (const texts of Object.values(page)) {
        delete texts.heading;
        delete texts.text;
      }
    }
    (old as unknown as SeoSettings).verification.yandex = 'kept-code';
    putSetting(db, 'seo', old);
    const { settings, updatedAt } = (await app.inject({ method: 'GET', url: '/api/admin/seo', headers: { cookie } })).json();
    expect(updatedAt).toEqual(expect.any(Number));
    expect(settings.verification.yandex).toBe('kept-code');
    expect(settings.pages.profile.ru.heading).toBe(defaults.pages.profile.ru.heading);
  });

  it('an og:image alt saved as one string becomes the English one; the other languages take the defaults', async () => {
    const { app, db, cookie } = await setup();
    putSetting(db, 'seo', { ...structuredClone(defaults), ogImageAlt: 'Saved alt' });
    const { settings } = (await app.inject({ method: 'GET', url: '/api/admin/seo', headers: { cookie } })).json();
    expect(settings.ogImageAlt).toEqual({ ...defaults.ogImageAlt, en: 'Saved alt' });
  });

  it('support pages: https links on their own platform, or empty', async () => {
    const { app, cookie } = await setup();
    const put = (support: SeoSettings['support']) =>
      app.inject({ method: 'PUT', url: '/api/admin/seo', headers: { cookie }, payload: { ...structuredClone(defaults), support } });
    const bad = await put({ boosty: 'https://www.patreon.com/checkblade', patreon: 'http://patreon.com/checkblade' });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().issues.map((issue: { path: string }) => issue.path)).toEqual(expect.arrayContaining(['support.boosty', 'support.patreon']));
    const ok = await put({ boosty: ' https://boosty.to/other ', patreon: '' });
    expect(ok.statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/seo' })).json().support).toEqual({ boosty: 'https://boosty.to/other', patreon: '' });
  });

  it('settings saved before the support pages existed get them from the defaults', async () => {
    const { app, db, cookie } = await setup();
    const { support: _support, ...old } = structuredClone(defaults);
    putSetting(db, 'seo', { ...old, metrika: '777' });
    const { settings } = (await app.inject({ method: 'GET', url: '/api/admin/seo', headers: { cookie } })).json();
    expect(settings.support).toEqual(defaults.support);
    expect(settings.metrika).toBe('777');
  });
});
