import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

/** Server settings from the environment (see server/.env.example) */
const schema = z.object({
  PORT: z.coerce.number().int().positive().default(8080),
  /** Directory for the SQLite database and its backups */
  DATA_DIR: z.string().default('./data'),
  ADMIN_USER: z.string().min(1, 'ADMIN_USER is required'),
  /** argon2 hash of the password: npm run hash-password */
  ADMIN_PASSWORD_HASH: z.string().startsWith('$argon2', 'ADMIN_PASSWORD_HASH must be an argon2 hash (npm run hash-password)'),
  /** Public site address, for the previews in the admin panel */
  SITE_URL: z.string().default(''),
  /** Secure session cookie (HTTPS only); turn off only for local development over http */
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  /** Fine-grained GitHub token with Actions: write on GITHUB_REPO (publishing) */
  GITHUB_TOKEN: z.string().default(''),
  /** owner/name of the site's repository */
  GITHUB_REPO: z.string().default(''),
  GITHUB_REF: z.string().default('master'),
  GITHUB_WORKFLOW: z.string().default('deploy-site.yml'),
  /** Yandex OAuth token with Metrica statistics and counter management rights */
  YANDEX_METRIKA_TOKEN: z.string().default(''),
  /**
   * Social networks (src/social/): the admin server's public address (OAuth redirects, media links
   * for Instagram) and the key the tokens, app keys and proxy address are encrypted with in the
   * database. Everything else (accounts, app keys, the proxy) is set in the admin panel.
   */
  ADMIN_PUBLIC_URL: z
    .string()
    .default('')
    .refine((v) => v === '' || /^https?:\/\/[^/]+$/.test(v.replace(/\/+$/, '')), 'ADMIN_PUBLIC_URL: address like https://admin.example.com, without a path')
    .transform((v) => v.replace(/\/+$/, '')),
  SOCIAL_SECRET: z
    .string()
    .default('')
    .refine((v) => v === '' || v.length >= 32, 'SOCIAL_SECRET: at least 32 characters (openssl rand -hex 32)'),
  /** seo.defaults.json of the site (the repository root in development) */
  SEO_DEFAULTS_FILE: z.string().optional(),
});

export type Config = z.infer<typeof schema>;

const here = dirname(fileURLToPath(import.meta.url));

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config & { seoDefaultsFile: string; adminDir: string } {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('\n  ');
    throw new Error(`Invalid server configuration:\n  ${problems}`);
  }
  const config = parsed.data;
  // src/ or dist/ → server/ → repository root
  const seoDefaultsFile = resolve(config.SEO_DEFAULTS_FILE ?? join(here, '..', '..', 'seo.defaults.json'));
  if (!existsSync(seoDefaultsFile)) throw new Error(`SEO defaults not found: ${seoDefaultsFile}`);
  return { ...config, seoDefaultsFile, adminDir: join(here, '..', 'dist-admin') };
}
