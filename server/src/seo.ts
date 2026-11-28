import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { Db, getSetting, putSetting } from './db.js';

/**
 * SEO settings of the public site: the same shape as seo.defaults.json at the repository root,
 * which the site's build reads (seo-plugin.js) from GET /api/seo. The admin panel edits them.
 */
export const PAGES = ['home', 'play', 'profile'] as const;
export const LANGUAGES = ['en', 'ru', 'zh'] as const;
/** Lengths search engines show in full; longer texts are allowed but flagged in the admin panel */
export const TITLE_LIMIT = 60;
export const DESCRIPTION_LIMIT = 160;

// Messages are shown under the fields of the admin panel
const required = 'Обязательное поле';
const maxLength = (n: number) => `Не длиннее ${n} символов`;
const code = /^[\w-]*$/;
const codeMessage = 'Только латинские буквы, цифры, - и _';

const texts = z.object({
  title: z.string().trim().min(1, required).max(120, maxLength(120)),
  description: z.string().trim().min(1, required).max(300, maxLength(300)),
  intro: z.string().trim().min(1, required).max(2000, maxLength(2000)),
});
const languages = z.object({ en: texts, ru: texts, zh: texts });

export const seoSchema = z.object({
  siteName: z.string().trim().min(1, required).max(80, maxLength(80)),
  ogImageAlt: z.string().trim().max(200, maxLength(200)),
  indexing: z.boolean(),
  verification: z.object({
    // The content of the verification meta tags
    google: z.string().trim().regex(code, codeMessage).max(100, maxLength(100)),
    yandex: z.string().trim().regex(code, codeMessage).max(100, maxLength(100)),
  }),
  metrika: z.string().trim().regex(/^\d{0,12}$/, 'Только цифры'),
  pages: z.object({ home: languages, play: languages, profile: languages }),
});

export type SeoSettings = z.infer<typeof seoSchema>;

const KEY = 'seo';

export function readDefaults(file: string): SeoSettings {
  return seoSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
}

/** Saved settings, or the defaults until the admin saves */
export function getSeo(db: Db, defaultsFile: string): { settings: SeoSettings; updatedAt: number | null } {
  const saved = getSetting<SeoSettings>(db, KEY);
  if (saved) {
    const parsed = seoSchema.safeParse(saved.value);
    if (parsed.success) return { settings: parsed.data, updatedAt: saved.updatedAt };
  }
  return { settings: readDefaults(defaultsFile), updatedAt: null };
}

export function saveSeo(db: Db, settings: SeoSettings) {
  putSetting(db, KEY, settings);
}
