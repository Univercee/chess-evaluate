import type { Language } from './i18n';

/**
 * SEO config embedded in the page at build time (seo-plugin.js, <script id="seo-config">): page
 * texts in every language, the site address and the Metrica counter. The app uses it to keep the
 * document title, description and canonical in step with the tab and language, and shows each
 * page's heading and text (SeoContent).
 */
export type SeoPage = 'home' | 'analysis' | 'play' | 'openings' | 'profile' | 'animations' | 'privacy' | 'terms';

/** The legal pages: their whole content is the page's text from the SEO config */
export const LEGAL_PAGES: readonly SeoPage[] = ['privacy', 'terms'];

/** Path of each page under the site base ("" = the base itself) */
export const PAGE_PATHS: Record<SeoPage, string> = { home: '', analysis: 'analysis', play: 'play', openings: 'openings', profile: 'profile', animations: 'animations', privacy: 'privacy', terms: 'terms' };

export interface SeoTexts {
  title: string;
  description: string;
  /** The page's visible h1 */
  heading: string;
  /** The text at the bottom of the page: its first paragraph, then the rest (src/seoText.ts) */
  intro: string;
  text: string;
}

export interface SupportLinks {
  boosty: string;
  patreon: string;
}

export interface SeoConfig {
  /** Absolute site address without a trailing slash; empty when the build had none */
  siteUrl: string;
  siteName: string;
  /** Yandex Metrica counter number; empty = no counter */
  metrika: string;
  /** The project's support pages (seo.defaults.json); empty = none (src/support.ts) */
  support?: SupportLinks;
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
  if (path === 'analysis') return 'analysis';
  if (path === 'play') return 'play';
  if (path === 'openings') return 'openings';
  if (path === 'profile') return 'profile';
  if (path === 'animations') return 'animations';
  if (path === 'privacy') return 'privacy';
  if (path === 'terms') return 'terms';
  // The home page, and any other path (404.html is the home page)
  return 'home';
}

/** A page's texts in a language; null when the build embedded no config */
export function getSeoTexts(page: SeoPage, language: Language): SeoTexts | null {
  return getSeoConfig()?.pages[page]?.[language] ?? null;
}
