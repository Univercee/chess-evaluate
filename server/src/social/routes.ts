import type { FastifyInstance, FastifyReply } from 'fastify';
import { createReadStream } from 'node:fs';
import type { Readable } from 'node:stream';
import { z } from 'zod';
import type { Db } from '../db.js';
import { AccountView, deleteAccount, listAccounts, saveAccount, updateAvatar } from './accounts.js';
import { isOAuthNetwork, Kind, KIND_NETWORKS, missingKeys, Network, NETWORKS, SocialError, StoredFile } from './common.js';
import { checkPublicLink, getMedia, MEDIA_TYPES, saveMediaStream, storedFile } from './media.js';
import { BaseSettings, checkConnections, resolveSettings, settingsView, updateSettings } from './settings.js';
import { finishLogin, freshAccount, startLogin } from './oauth.js';
import { createPost, deletePost, listPosts, publishDue, retryPost } from './posts.js';
import { getChannelStats, getTelegramStats, getVkStats, socialHistory } from './stats.js';
import { linkTelegram, telegramAvatar, telegramChannel, telegramProfile, updateTelegramProfile } from './telegram.js';
import { creatorInfo } from './tiktok.js';
import { linkVk, updateVkProfile, vkCommunity, vkProfile } from './vk.js';

export interface SocialStatus {
  networks: Record<Network, { account: AccountView | null; oauth: boolean; missing: string | null }>;
  kinds: Record<Kind, readonly Network[]>;
}

const networkParam = z.object({ network: z.enum(NETWORKS) });
const days = z.object({ days: z.enum(['7', '30', '90']).default('30'), refresh: z.enum(['0', '1']).default('0') });
const metaHeader = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

/** A file sent whole or a byte range of it (Range: bytes=a-b), for video players and Meta's downloader */
function sendFile(reply: FastifyReply, file: StoredFile, range: string | undefined, cache: string) {
  reply.header('Content-Type', file.type).header('Accept-Ranges', 'bytes').header('Cache-Control', cache);
  const match = range?.match(/^bytes=(\d*)-(\d*)$/);
  if (match && (match[1] || match[2])) {
    let start = match[1] ? Number(match[1]) : file.size - Number(match[2]);
    let end = match[1] && match[2] ? Number(match[2]) : file.size - 1;
    start = Math.max(0, start);
    end = Math.min(end, file.size - 1);
    if (start > end) return reply.code(416).header('Content-Range', `bytes */${file.size}`).send();
    return reply
      .code(206)
      .header('Content-Range', `bytes ${start}-${end}/${file.size}`)
      .header('Content-Length', end - start + 1)
      .send(createReadStream(file.path, { start, end }));
  }
  return reply.header('Content-Length', file.size).send(createReadStream(file.path));
}

/**
 * Public routes: the OAuth callback (the network sends the browser back here) and the signed,
 * expiring media links Instagram downloads from.
 */
export async function registerPublicSocialRoutes(app: FastifyInstance, db: Db, base: BaseSettings) {
  const current = () => resolveSettings(db, base);
  app.get('/api/social/oauth/:network/callback', async (request, reply) => {
    const { network } = z.object({ network: z.string() }).parse(request.params);
    const query = z
      .object({ code: z.string().optional(), state: z.string().optional(), error: z.string().optional(), error_description: z.string().optional() })
      .parse(request.query);
    try {
      const linked = await finishLogin(db, current(), network, query);
      return reply.redirect(`/?connected=${linked}#social`);
    } catch (err) {
      request.log.warn({ err }, 'social login failed');
      const text = err instanceof SocialError ? err.message : 'Не удалось подключить аккаунт';
      return reply.redirect(`/?social_error=${encodeURIComponent(text)}#social`);
    }
  });

  app.get('/api/social/public-media/:file', async (request, reply) => {
    const { file } = z.object({ file: z.string().regex(/^[0-9a-f-]{36}\.[a-z0-9]+$/) }).parse(request.params);
    const { exp, sig } = z.object({ exp: z.coerce.number().int(), sig: z.string().max(100) }).parse(request.query);
    const id = file.split('.')[0];
    if (!checkPublicLink(id, exp, sig, current().secret)) return reply.code(403).send({ error: 'Ссылка недействительна или устарела' });
    if (!getMedia(db, id)) return reply.code(404).send({ error: 'Файл не найден' });
    return sendFile(reply, storedFile(db, current().dataDir, id), request.headers.range, 'private, max-age=3600');
  });
}

/**
 * The social networks section of the admin API (/api/admin/social/…), registered inside the session
 * check. Files are uploaded as the request body itself (Content-Type: the file's type, X-File-Name:
 * its name, URI-encoded; for a video, X-Media-Width/Height/Duration as the panel measured them),
 * streamed to disk.
 */
export async function registerSocialRoutes(admin: FastifyInstance, db: Db, base: BaseSettings) {
  const current = () => resolveSettings(db, base);
  await admin.register(async (social) => {
    // The body stays a stream: saveMediaStream writes it to disk and enforces the size limit
    social.addContentTypeParser(Object.keys(MEDIA_TYPES), (_request, payload, done) => done(null, payload));

    // Publishing runs in the background: a video upload can take longer than the request
    const publishSoon = () => void publishDue(db, current()).catch((err) => social.log.error({ err }, 'social publishing failed'));

    social.get('/api/admin/social/status', async (): Promise<SocialStatus> => {
      const accounts = new Map(listAccounts(db, current()).map((a) => [a.network, a]));
      const networks = Object.fromEntries(
        NETWORKS.map((network) => [network, { account: accounts.get(network) ?? null, oauth: isOAuthNetwork(network), missing: missingKeys(current(), network) }])
      ) as SocialStatus['networks'];
      return { networks, kinds: KIND_NETWORKS };
    });

    // App keys and the proxy (secrets are never sent back: only whether they are set)
    social.get('/api/admin/social/settings', async () => settingsView(db, base));
    social.put('/api/admin/social/settings', async (request) => updateSettings(db, base, request.body));
    // Which hosts this server reaches, directly and through the proxy
    social.post('/api/admin/social/settings/check', async () => checkConnections(current()));

    // The network's login page, opened by the panel
    social.get('/api/admin/social/connect/:network', async (request) => {
      const { network } = networkParam.parse(request.params);
      return { url: startLogin(db, current(), network) };
    });

    social.post('/api/admin/social/accounts/telegram', async (request) => {
      const body = z
        .object({ token: z.string().trim().regex(/^\d+:[\w-]+$/, 'Токен вида 123456:ABC…'), channel: z.string().trim().regex(/^(@\w{4,}|-100\d+)$/, '@имя канала или id вида -100…') })
        .parse(request.body);
      saveAccount(db, current(), { network: 'telegram', ...(await linkTelegram(body.token, body.channel)) });
      return { ok: true };
    });

    social.post('/api/admin/social/accounts/vk', async (request) => {
      const body = z
        .object({ token: z.string().trim().min(20, 'Слишком короткий ключ'), groupId: z.string().trim().regex(/^\d+$/, 'Только цифры id сообщества, без минуса') })
        .parse(request.body);
      saveAccount(db, current(), { network: 'vk', ...(await linkVk(body.token, body.groupId)) });
      return { ok: true };
    });

    social.delete('/api/admin/social/accounts/:network', async (request) => {
      const { network } = networkParam.parse(request.params);
      deleteAccount(db, network);
      return { ok: true };
    });

    // What the TikTok account may post (privacy options, limits), shown before publishing
    social.get('/api/admin/social/tiktok/creator', async () => creatorInfo((await freshAccount(db, current(), 'tiktok')).tokens.access));

    social.post('/api/admin/social/media', async (request) => {
      const type = (request.headers['content-type'] ?? '').split(';')[0].trim();
      const name = decodeURIComponent(String(request.headers['x-file-name'] ?? ''));
      const meta = {
        width: metaHeader(request.headers['x-media-width']),
        height: metaHeader(request.headers['x-media-height']),
        duration: metaHeader(request.headers['x-media-duration']),
      };
      return saveMediaStream(db, current().dataDir, request.body as Readable, type, name, meta);
    });

    // The file back, for previews in the panel
    social.get('/api/admin/social/media/:id', async (request, reply) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
      if (!getMedia(db, id)) return reply.code(404).send({ error: 'Файл не найден' });
      return sendFile(reply, storedFile(db, current().dataDir, id), request.headers.range, 'private, max-age=86400');
    });

    social.get('/api/admin/social/profile/:network', async (request) => {
      const { network } = z.object({ network: z.enum(['telegram', 'vk']) }).parse(request.params);
      const account = await freshAccount(db, current(), network);
      return network === 'telegram' ? telegramProfile(telegramChannel(account)) : vkProfile(vkCommunity(account));
    });

    social.put('/api/admin/social/profile/:network', async (request) => {
      const { network } = z.object({ network: z.enum(['telegram', 'vk']) }).parse(request.params);
      const account = await freshAccount(db, current(), network);
      if (network === 'telegram') {
        const body = z
          .object({
            title: z.string().trim().min(1, 'Обязательное поле').max(128, 'Не длиннее 128 символов').optional(),
            description: z.string().trim().max(255, 'Не длиннее 255 символов').optional(),
            photoId: z.string().uuid().optional(),
          })
          .parse(request.body);
        const photo = body.photoId ? storedFile(db, current().dataDir, body.photoId) : undefined;
        const channel = telegramChannel(account);
        await updateTelegramProfile(channel, { title: body.title, description: body.description, photo });
        // The card shows the new photo
        if (photo) updateAvatar(db, 'telegram', await telegramAvatar(channel).catch(() => account.avatar));
        return telegramProfile(channel);
      }
      const body = z
        .object({
          title: z.string().trim().min(1, 'Обязательное поле').max(48, 'Не длиннее 48 символов').optional(),
          description: z.string().trim().max(4000, 'Не длиннее 4000 символов').optional(),
          website: z.union([z.literal(''), z.string().trim().url('Нужен адрес вида https://…')]).optional(),
          photoId: z.string().uuid().optional(),
        })
        .parse(request.body);
      const photo = body.photoId ? storedFile(db, current().dataDir, body.photoId) : undefined;
      const community = vkCommunity(account);
      await updateVkProfile(community, { title: body.title, description: body.description, website: body.website, photo });
      return vkProfile(community);
    });

    social.get('/api/admin/social/posts', async () => listPosts(db));

    social.post('/api/admin/social/posts', async (request) => {
      const post = createPost(db, current(), request.body as never);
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

    // The cards' small charts: followers, views and likes by day
    social.get('/api/admin/social/history', async (request) => {
      const { days: period } = days.parse(request.query);
      return socialHistory(db, current(), Number(period));
    });

    social.get('/api/admin/social/stats/:network', async (request) => {
      const { network } = networkParam.parse(request.params);
      const query = days.parse(request.query);
      const period = Number(query.days);
      const refresh = query.refresh === '1';
      if (network === 'telegram') return getTelegramStats(db, current(), period);
      if (network === 'vk') return getVkStats(db, current(), period, refresh);
      return getChannelStats(db, current(), network, period, refresh);
    });
  });
}
