import Fastify, { FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { z } from 'zod';
import type { Config } from './config.js';
import type { Db } from './db.js';
import { attemptLimiter, checkCredentials, createSession, deleteSession, readSessionCookie, requireSession, sessionCookie } from './auth.js';
import { getSeo, saveSeo, seoSchema } from './seo.js';
import { GithubError, listDeploys, startDeploy } from './github.js';
import { ensureGoals, getStats, MetrikaError } from './metrika.js';
import { SocialError } from './social/common.js';
import { BaseSettings, resolveSettings } from './social/settings.js';
import { cancelPlanPublication, CHANNELS, createPlanItem, deletePlanItem, listPlan, PlanError, planStats, publishPlanCell, savePlanDraft, updatePlanCell, updatePlanItem } from './plan.js';
import { publishDue } from './social/posts.js';
import { registerPublicSocialRoutes, registerSocialRoutes } from './social/routes.js';

export type AppConfig = Config & { seoDefaultsFile: string; adminDir: string };

/** The social networks' settings from .env (src/social/settings.ts adds the panel's) */
export function socialBase(config: AppConfig): BaseSettings {
  return { dataDir: config.DATA_DIR, publicUrl: config.ADMIN_PUBLIC_URL, secret: config.SOCIAL_SECRET };
}

/** The HTTP server: public SEO endpoint, admin API and the admin panel's static files */
export async function buildApp(config: AppConfig, db: Db, { logLevel = 'info' }: { logLevel?: string } = {}): Promise<FastifyInstance> {
  // Behind a reverse proxy (nginx, Caddy): the client IP (for login rate limits) comes from X-Forwarded-For
  const app = Fastify({ logger: { level: logLevel }, trustProxy: true, bodyLimit: 256 * 1024 });

  const social = socialBase(config);

  const github = { token: config.GITHUB_TOKEN, repo: config.GITHUB_REPO, ref: config.GITHUB_REF, workflow: config.GITHUB_WORKFLOW };

  // Errors of upstream APIs and validation become clear JSON messages for the admin panel
  app.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
    if (error instanceof GithubError || error instanceof MetrikaError) {
      return reply.code(error.status >= 500 ? error.status : 502).send({ error: error.message });
    }
    if (error instanceof SocialError || error instanceof PlanError) return reply.code(error.status).send({ error: error.message });
    if (error instanceof z.ZodError) {
      return reply.code(400).send({ error: 'Неверные данные', issues: error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
    }
    if (error.statusCode && error.statusCode < 500) return reply.code(error.statusCode).send({ error: error.message });
    request.log.error(error);
    return reply.code(500).send({ error: 'Ошибка сервера' });
  });

  app.get('/health', async () => ({ ok: true }));

  // Public: read by the site's build (seo-plugin.js)
  app.get('/api/seo', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store');
    return getSeo(db, config.seoDefaultsFile).settings;
  });

  // Public social routes: the networks' OAuth callbacks and media links for Instagram
  await registerPublicSocialRoutes(app, db, social);

  // Login: at most 5 attempts per minute per client
  const loginAllowed = attemptLimiter(5, 60_000);
  app.post(
    '/api/admin/login',
    async (request, reply) => {
      if (!loginAllowed(request.ip)) return reply.code(429).send({ error: 'Слишком много попыток входа, подождите минуту' });
      const body = z.object({ username: z.string().max(200), password: z.string().max(500) }).parse(request.body);
      const ok = await checkCredentials(body.username, body.password, config.ADMIN_USER, config.ADMIN_PASSWORD_HASH);
      if (!ok) return reply.code(401).send({ error: 'Неверный логин или пароль' });
      const { token, maxAge } = createSession(db);
      reply.header('set-cookie', sessionCookie(token, maxAge, config.COOKIE_SECURE));
      return { ok: true };
    }
  );

  // Everything else under /api/admin needs a session
  await app.register(async (admin) => {
    admin.addHook('preHandler', requireSession(db));

    admin.post('/api/admin/logout', async (request, reply) => {
      deleteSession(db, readSessionCookie(request));
      reply.header('set-cookie', sessionCookie('', 0, config.COOKIE_SECURE));
      return { ok: true };
    });

    admin.get('/api/admin/me', async () => ({
      user: config.ADMIN_USER,
      siteUrl: config.SITE_URL.replace(/\/+$/, ''),
      publishing: !!(config.GITHUB_TOKEN && config.GITHUB_REPO),
      metrikaApi: !!config.YANDEX_METRIKA_TOKEN,
    }));

    await registerSocialRoutes(admin, db, social);

    // The content plan (src/plan.ts)
    const planId = z.object({ id: z.coerce.number().int().positive() });
    admin.get('/api/admin/plan', async () => listPlan(db));
    admin.post('/api/admin/plan', async (request) => createPlanItem(db, request.body));
    admin.put('/api/admin/plan/:id', async (request) => updatePlanItem(db, planId.parse(request.params).id, request.body));
    admin.delete('/api/admin/plan/:id', async (request) => {
      deletePlanItem(db, planId.parse(request.params).id);
      return { ok: true };
    });
    admin.put('/api/admin/plan/:id/cells/:channel', async (request) => {
      const params = planId.extend({ channel: z.enum(CHANNELS) }).parse(request.params);
      return updatePlanCell(db, params.id, params.channel, request.body);
    });
    const planCell = planId.extend({ channel: z.enum(CHANNELS) });
    admin.put('/api/admin/plan/:id/cells/:channel/draft', async (request) => {
      const params = planCell.parse(request.params);
      return savePlanDraft(db, params.id, params.channel, request.body);
    });
    admin.post('/api/admin/plan/:id/cells/:channel/publish', async (request) => {
      const params = planCell.parse(request.params);
      const { publishAt } = z.object({ publishAt: z.number().int().positive().nullable().default(null) }).parse(request.body ?? {});
      const settings = resolveSettings(db, social);
      const post = publishPlanCell(db, settings, params.id, params.channel, publishAt);
      // In the background, like the Social tab's "now"
      if (post.publishAt <= Date.now()) void publishDue(db, settings).catch((err) => request.log.error({ err }, 'social publishing failed'));
      return post;
    });
    admin.post('/api/admin/plan/:id/cells/:channel/cancel', async (request) => {
      const params = planCell.parse(request.params);
      return cancelPlanPublication(db, params.id, params.channel);
    });
    admin.get('/api/admin/plan/stats', async (request) => {
      const { refresh } = z.object({ refresh: z.enum(['0', '1']).default('0') }).parse(request.query);
      return planStats(db, resolveSettings(db, social), refresh === '1');
    });

    admin.get('/api/admin/seo', async () => getSeo(db, config.seoDefaultsFile));

    admin.put('/api/admin/seo', async (request) => {
      const settings = seoSchema.parse(request.body);
      saveSeo(db, settings);
      return getSeo(db, config.seoDefaultsFile);
    });

    admin.post('/api/admin/publish', async () => {
      await startDeploy(github);
      return { ok: true };
    });

    admin.get('/api/admin/deploys', async () => listDeploys(github));

    admin.get('/api/admin/stats', async (request, reply) => {
      const query = z
        .object({ days: z.enum(['7', '30', '90']).default('30'), refresh: z.enum(['0', '1']).default('0') })
        .parse(request.query);
      const counter = getSeo(db, config.seoDefaultsFile).settings.metrika;
      if (!counter) return reply.code(409).send({ error: 'Не указан номер счётчика Метрики (вкладка SEO)' });
      return getStats(db, config.YANDEX_METRIKA_TOKEN, counter, Number(query.days), query.refresh === '1');
    });

    admin.post('/api/admin/metrika/goals', async (_request, reply) => {
      const counter = getSeo(db, config.seoDefaultsFile).settings.metrika;
      if (!counter) return reply.code(409).send({ error: 'Не указан номер счётчика Метрики (вкладка SEO)' });
      return { created: await ensureGoals(config.YANDEX_METRIKA_TOKEN, counter) };
    });
  });

  // The admin panel (built by `vite build --config admin/vite.config.ts`), a single-page app
  if (existsSync(config.adminDir)) {
    await app.register(fastifyStatic, { root: config.adminDir, prefix: '/' });
    app.setNotFoundHandler((request, reply) => {
      if (request.method === 'GET' && !request.url.startsWith('/api/')) return reply.sendFile('index.html');
      return reply.code(404).send({ error: 'Не найдено' });
    });
  }

  return app;
}
