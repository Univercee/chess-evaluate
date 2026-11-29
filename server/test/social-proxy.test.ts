import { mkdtempSync, openAsBlob, rmSync, writeFileSync } from 'node:fs';
import { createServer, Server } from 'node:http';
import { AddressInfo, connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { configureProxy, formData, probe, request } from '../src/social/http.js';

/**
 * The proxy of telegram-api-proxy as the admin server meets it: an HTTP proxy that opens CONNECT
 * tunnels, with Basic auth. Here a local one, in front of a local "API" that records what arrives.
 */
let api: Server;
let proxy: Server;
let apiUrl: string;
let proxyPort: number;
const received: { method?: string; type?: string; body: Buffer }[] = [];
const tunnels: { target: string; auth: string | undefined }[] = [];
const dir = mkdtempSync(join(tmpdir(), 'social-proxy-'));

beforeAll(async () => {
  api = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      received.push({ method: req.method, type: req.headers['content-type'], body: Buffer.concat(chunks) });
      res.setHeader('Content-Type', 'application/json');
      res.end('{"ok":true}');
    });
  });
  proxy = createServer((_req, res) => res.writeHead(405).end());
  proxy.on('connect', (req, socket, head) => {
    tunnels.push({ target: req.url ?? '', auth: req.headers['proxy-authorization'] });
    // A host missing from its PROXY_HOSTS, or a wrong password
    if (req.url?.startsWith('localhost:')) return socket.end('HTTP/1.1 403 Filtered\r\n\r\n');
    if (req.headers['proxy-authorization']?.includes(Buffer.from('checkblade:wrong-password-0123456789').toString('base64'))) {
      return socket.end('HTTP/1.1 407 Proxy Authentication Required\r\n\r\n');
    }
    const [host, port] = (req.url ?? '').split(':');
    const upstream = connect(Number(port), host, () => {
      socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      upstream.write(head);
      upstream.pipe(socket);
      socket.pipe(upstream);
    });
    upstream.on('error', () => socket.destroy());
  });
  await new Promise<void>((resolve) => api.listen(0, '127.0.0.1', resolve));
  await new Promise<void>((resolve) => proxy.listen(0, '127.0.0.1', resolve));
  apiUrl = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
  proxyPort = (proxy.address() as AddressInfo).port;
});

afterEach(() => {
  configureProxy('');
  received.length = 0;
  tunnels.length = 0;
});

afterAll(async () => {
  await new Promise((resolve) => api.close(resolve));
  await new Promise((resolve) => proxy.close(resolve));
  rmSync(dir, { recursive: true, force: true });
});

describe('social: checking the way to the networks', () => {
  it('says whether a host answers, straight or through the proxy, and why not', async () => {
    const good = `http://checkblade:proxy-password-0123456789@127.0.0.1:${proxyPort}`;
    expect(await probe(`${apiUrl}/`, null)).toBe('ok (HTTP 200)');
    expect(await probe(`${apiUrl}/`, good)).toBe('ok (HTTP 200)');
    expect(tunnels).toHaveLength(1);
    expect(await probe(apiUrl.replace('127.0.0.1', 'localhost') + '/', good)).toContain('прокси отказал');
    expect(await probe(`${apiUrl}/`, `http://checkblade:wrong-password-0123456789@127.0.0.1:${proxyPort}`)).toBe('прокси не принял пароль');
    expect(await probe(`${apiUrl}/`, 'http://checkblade:proxy-password-0123456789@127.0.0.1:9')).toBe('соединение отклонено');
  });
});

describe('social: requests through the proxy', () => {
  it('tunnels a proxied network with the password, multipart files arriving whole', async () => {
    configureProxy(`http://checkblade:proxy-password-0123456789@127.0.0.1:${proxyPort}`);
    const path = join(dir, 'clip.mp4');
    writeFileSync(path, Buffer.from('video-bytes-'.repeat(1000)));
    const form = formData('telegram');
    form.append('chat_id', '@checkblade');
    form.append('video', await openAsBlob(path, { type: 'video/mp4' }), 'clip.mp4');
    const response = await request('telegram', `${apiUrl}/botTOKEN/sendVideo`, { method: 'POST', body: form });
    expect(await response.json()).toEqual({ ok: true });

    expect(tunnels).toHaveLength(1);
    expect(tunnels[0].target).toBe(apiUrl.replace('http://', ''));
    expect(tunnels[0].auth).toBe(`Basic ${Buffer.from('checkblade:proxy-password-0123456789').toString('base64')}`);
    const [upload] = received;
    expect(upload.type).toMatch(/^multipart\/form-data; boundary=/);
    const body = upload.body.toString();
    expect(body).toContain('name="chat_id"');
    expect(body).toContain('@checkblade');
    expect(body).toContain('filename="clip.mp4"');
    expect(body).toContain('video-bytes-'.repeat(1000));

    // JSON and form bodies too
    await request('youtube', `${apiUrl}/token`, { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token' }) });
    expect(received[1].body.toString()).toBe('grant_type=refresh_token');
    expect(tunnels).toHaveLength(2);
  });

  it('sends VK directly, and names the proxy (not its password) when it is down', async () => {
    configureProxy(`http://checkblade:proxy-password-0123456789@127.0.0.1:${proxyPort}`);
    await request('vk', `${apiUrl}/method/wall.post`, { method: 'POST', body: new URLSearchParams({ v: '5.199' }) });
    expect(received).toHaveLength(1);
    expect(tunnels).toHaveLength(0);

    configureProxy('http://checkblade:proxy-password-0123456789@127.0.0.1:9');
    const error = await request('instagram', `${apiUrl}/me`).catch((err: Error) => err);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain('Instagram: сервер не отвечает через прокси 127.0.0.1:9');
    expect((error as Error).message).not.toContain('proxy-password');
  });
});
