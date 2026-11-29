/**
 * The site language from the browser's preferred languages (navigator.languages, most preferred
 * first): the first one the site has wins ("de-DE, en-US" → English, "uk, ru" → Russian), and
 * Russian when none is (the site's main audience). Pure, so it is tested without a browser.
 */
export type SiteLanguage = 'en' | 'ru' | 'zh';

export const DEFAULT_LANGUAGE: SiteLanguage = 'ru';

const SUPPORTED: readonly SiteLanguage[] = ['en', 'ru', 'zh'];

export function languageFromBrowser(preferred: readonly string[]): SiteLanguage {
  for (const tag of preferred) {
    // "zh-Hant-TW" → "zh", "en_US" → "en"
    const primary = tag.toLowerCase().split(/[-_]/)[0] as SiteLanguage;
    if (SUPPORTED.includes(primary)) return primary;
  }
  return DEFAULT_LANGUAGE;
}
