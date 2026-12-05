import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { Db, getSetting, putSetting } from './db.js';

/**
 * SEO settings of the public site: the same shape as seo.defaults.json at the repository root,
 * which the site's build reads (seo-plugin.js) from GET /api/seo. The admin panel edits them.
 */
export const PAGES = ['home', 'analysis', 'play', 'profile', 'animations', 'privacy', 'terms'] as const;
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
  // The visible h1 of the page
  heading: z.string().trim().min(1, required).max(120, maxLength(120)),
  // The first paragraph of the text at the bottom of the page (and of the static HTML)
  intro: z.string().trim().min(1, required).max(2000, maxLength(2000)),
  // The rest of that text: "## " headings, "- " and "1. " lists, blank lines between blocks
  text: z.string().trim().max(8000, maxLength(8000)),
});
const languages = z.object({ en: texts, ru: texts, zh: texts });
const alt = z.string().trim().max(200, maxLength(200));
/** A support page's address: empty, or https on that platform's own site */
const supportLink = (host: RegExp, example: string) =>
  z
    .string()
    .trim()
    .max(200, maxLength(200))
    .refine((value) => {
      if (!value) return true;
      try {
        const url = new URL(value);
        return url.protocol === 'https:' && host.test(url.hostname);
      } catch {
        return false;
      }
    }, `Ссылка вида ${example}`);

export const seoSchema = z.object({
  siteName: z.string().trim().min(1, required).max(80, maxLength(80)),
  // The link preview image's description, per language (the images are og-image[.ru|.zh].png)
  ogImageAlt: z.object({ en: alt, ru: alt, zh: alt }),
  indexing: z.boolean(),
  verification: z.object({
    // The content of the verification meta tags
    google: z.string().trim().regex(code, codeMessage).max(100, maxLength(100)),
    yandex: z.string().trim().regex(code, codeMessage).max(100, maxLength(100)),
  }),
  metrika: z.string().trim().regex(/^\d{0,12}$/, 'Только цифры'),
  // The project's support pages: the site's "Support the project" links (Boosty for Russian, Patreon
  // for the other languages; when one is empty, the other; none = no link)
  support: z.object({
    boosty: supportLink(/^(www\.)?boosty\.to$/, 'https://boosty.to/имя'),
    patreon: supportLink(/^(www\.)?patreon\.com$/, 'https://www.patreon.com/имя'),
  }),
  pages: z.object({ home: languages, analysis: languages, play: languages, profile: languages, animations: languages, privacy: languages, terms: languages }),
});

export type SeoSettings = z.infer<typeof seoSchema>;

const KEY = 'seo';

export function readDefaults(file: string): SeoSettings {
  return seoSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
}

/**
 * Saved settings with fields added since they were saved taken from the defaults (so a new field
 * doesn't discard them), or the defaults until the admin saves
 */
export function getSeo(db: Db, defaultsFile: string): { settings: SeoSettings; updatedAt: number | null } {
  const defaults = readDefaults(defaultsFile);
  const saved = getSetting<Partial<SeoSettings>>(db, KEY);
  if (saved) {
    const parsed = seoSchema.safeParse(withDefaults(saved.value, defaults));
    if (parsed.success) return { settings: parsed.data, updatedAt: saved.updatedAt };
  }
  return { settings: defaults, updatedAt: null };
}

type SavedPages = Partial<Record<(typeof PAGES)[number], Partial<Record<(typeof LANGUAGES)[number], object>>>>;

/**
 * Settings saved before the home page became the landing page: their "home" texts describe the
 * analysis screen, which moved to /analysis. They become the analysis page's texts, and the home
 * page takes the defaults (the site's build does the same, seo-plugin.js migratePages).
 */
function migratePages(pages: SavedPages | undefined): SavedPages | undefined {
  if (!pages || pages.analysis || !pages.home) return pages;
  const { home, ...rest } = pages;
  return { ...rest, analysis: home };
}

function withDefaults(saved: Partial<SeoSettings>, defaults: SeoSettings): SeoSettings {
  const savedPages = migratePages(saved.pages as SavedPages | undefined);
  const pages = Object.fromEntries(
    PAGES.map((page) => [
      page,
      Object.fromEntries(LANGUAGES.map((lang) => [lang, { ...defaults.pages[page][lang], ...savedPages?.[page]?.[lang] }])),
    ])
  ) as SeoSettings['pages'];
  // The alt text was one (English) string before it had a version per language
  const savedAlt = saved.ogImageAlt as SeoSettings['ogImageAlt'] | string | undefined;
  const ogImageAlt = typeof savedAlt === 'string' ? { ...defaults.ogImageAlt, en: savedAlt } : { ...defaults.ogImageAlt, ...savedAlt };
  return { ...defaults, ...saved, verification: { ...defaults.verification, ...saved.verification }, support: { ...defaults.support, ...saved.support }, ogImageAlt, pages };
}

export function saveSeo(db: Db, settings: SeoSettings) {
  putSetting(db, KEY, settings);
}
