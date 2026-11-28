import type { Language } from './i18n';

/**
 * SEO config embedded in the page at build time (seo-plugin.js, <script id="seo-config">): page
 * titles and descriptions in every language, the site address and the Metrica counter. The app
 * uses it to keep the document title, description and canonical in step with the tab and language.
 */
export type SeoPage = 'home' | 'play' | 'profile';

/** Path of each page under the site base ("" = the base itself) */
export const PAGE_PATHS: Record<SeoPage, string> = { home: '', play: 'play', profile: 'profile' };

export interface SeoTexts {
  title: string;
  description: string;
}

export interface SeoConfig {
  /** Absolute site address without a trailing slash; empty when the build had none */
  siteUrl: string;
  siteName: string;
  /** Yandex Metrica counter number; empty = no counter */
  metrika: string;
  pages: Record<SeoPage, Record<Language, SeoTexts>>;
}

let config: SeoConfig | null | undefined;

export function getSeoConfig(): SeoConfig | null {
  if (config === undefined) {
    try {
      const element = document.getElementById('seo-config');
      config = element?.textContent ? (JSON.parse(element.textContent) as SeoConfig) : null;
    } catch {
      config = null;
    }
  }
  return config;
}

/** The page a path belongs to (paths include the site base, e.g. /chess-evaluate/play) */
export function pageForPath(pathname: string): SeoPage {
  const base = import.meta.env.BASE_URL.replace(/\/+$/, '');
  const path = (pathname.startsWith(base) ? pathname.slice(base.length) : pathname).replace(/^\/+|\/+$/g, '');
  if (path === 'play') return 'play';
  if (path === 'profile') return 'profile';
  return 'home';
}
