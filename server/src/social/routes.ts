import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db.js';
import { isConfigured, Network, NETWORKS, requireConfigured, SocialConfig } from './common.js';
import { getMedia, MAX_MEDIA_BYTES, MEDIA_TYPES, readMedia, saveMedia } from './media.js';
import { createPost, deletePost, listPosts, postInput, publishDue, retryPost } from './posts.js';
import { getTelegramStats, getVkStats } from './stats.js';
import { telegramProfile, updateTelegramProfile } from './telegram.js';
import { updateVkProfile, vkProfile } from './vk.js';

export interface SocialStatus {
  networks: Record<Network, { configured: boolean; account: string }>;
  /** Postiz (YouTube, TikTok, Instagram and the calendar), if set */
  postizUrl: string;
}

const days = z.object({ days: z.enum(['7', '30', '90']).default('30'), refresh: z.enum(['0', '1']).default('0') });

/**
 * The social networks section of the admin API (/api/admin/social/…), registered inside the session
 * check. Files are uploaded as the request body itself (Content-Type: the file's type, X-File-Name:
 * its name, URI-encoded), one per request.
 */
export async function registerSocialRoutes(admin: FastifyInstance, db: Db, config: SocialConfig & { dataDir: string; postizUrl: string }) {
  await admin.register(async (social) => {
    social.addContentTypeParser(Object.keys(MEDIA_TYPES), { parseAs: 'buffer', bodyLimit: MAX_MEDIA_BYTES }, (_request, body, done) =>
      done(null, body)
    );

    // Publishing runs in the background: a video upload can take longer than the request
    const publishSoon = () => void publishDue(db, config.dataDir, config).catch((err) => social.log.error({ err }, 'social publishing failed'));

    social.get('/api/admin/social/status', async (): Promise<SocialStatus> => ({
      networks: {
        telegram: { configured: isConfigured(config, 'telegram'), account: config.telegram.channel },
        vk: { configured: isConfigured(config, 'vk'), account: config.vk.groupId },
      },
      postizUrl: config.postizUrl,
    }));

    social.post('/api/admin/social/media', { bodyLimit: MAX_MEDIA_BYTES }, async (request, reply) => {
      const type = (request.headers['content-type'] ?? '').split(';')[0].trim();
      if (!Buffer.isBuffer(request.body)) return reply.code(415).send({ error: 'Поддерживаются только JPEG, PNG, WebP, MP4 и WebM' });
      const name = decodeURIComponent(String(request.headers['x-file-name'] ?? ''));
      return saveMedia(db, config.dataDir, request.body, type, name);
    });

    // The file back, for previews in the panel
    social.get('/api/admin/social/media/:id', async (request, reply) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
      const record = getMedia(db, id);
      if (!record) return reply.code(404).send({ error: 'Файл не найден' });
      const file = readMedia(db, config.dataDir, id);
      return reply.header('Content-Type', file.type).header('Cache-Control', 'private, max-age=86400').send(file.bytes);
    });

    social.get('/api/admin/social/profile/:network', async (request) => {
      const { network } = z.object({ network: z.enum(NETWORKS) }).parse(request.params);
      requireConfigured(config, network);
      return network === 'telegram' ? telegramProfile(config.telegram) : vkProfile(config.vk);
    });

    social.put('/api/admin/social/profile/:network', async (request) => {
      const { network } = z.object({ network: z.enum(NETWORKS) }).parse(request.params);
      requireConfigured(config, network);
      if (network === 'telegram') {
        const body = z
          .object({
            title: z.string().trim().min(1, 'Обязательное поле').max(128, 'Не длиннее 128 символов').optional(),
            description: z.string().trim().max(255, 'Не длиннее 255 символов').optional(),
            photoId: z.string().uuid().optional(),
          })
          .parse(request.body);
        const photo = body.photoId ? readMedia(db, config.dataDir, body.photoId) : undefined;
        await updateTelegramProfile(config.telegram, { title: body.title, description: body.description, photo });
        return telegramProfile(config.telegram);
      }
      const body = z
        .object({
          title: z.string().trim().min(1, 'Обязательное поле').max(48, 'Не длиннее 48 символов').optional(),
          description: z.string().trim().max(4000, 'Не длиннее 4000 символов').optional(),
          website: z.union([z.literal(''), z.string().trim().url('Нужен адрес вида https://…')]).optional(),
          photoId: z.string().uuid().optional(),
        })
        .parse(request.body);
      const photo = body.photoId ? readMedia(db, config.dataDir, body.photoId) : undefined;
      await updateVkProfile(config.vk, { title: body.title, description: body.description, website: body.website, photo });
      return vkProfile(config.vk);
    });

    social.get('/api/admin/social/posts', async () => listPosts(db));

    social.post('/api/admin/social/posts', async (request) => {
      const post = createPost(db, config, postInput.parse(request.body));
      if (post.publishAt <= Date.now()) publishSoon();
      return post;
    });

    social.delete('/api/admin/social/posts/:id', async (request) => {
      const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(request.params);
      deletePost(db, id);
      return { ok: true };
    });

    social.post('/api/admin/social/posts/:id/retry', async (request) => {
      const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(request.params);
      const post = retryPost(db, id);
      publishSoon();
      return post;
    });

    social.get('/api/admin/social/stats/:network', async (request) => {
      const { network } = z.object({ network: z.enum(NETWORKS) }).parse(request.params);
      const query = days.parse(request.query);
      requireConfigured(config, network);
      return network === 'telegram'
        ? getTelegramStats(db, config, Number(query.days))
        : getVkStats(db, config, Number(query.days), query.refresh === '1');
    });
  });
}
