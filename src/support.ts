import type { Language } from './i18n';
import { getSeoConfig, type SupportLinks } from './seo';

/**
 * The support page for the site's language: Boosty for Russian (Russian cards), Patreon for the
 * others; when that one isn't set, the other one. The addresses are set in the admin panel (SEO
 * config, `support`); null when neither is, and then the site shows no support link.
 */
export function supportUrl(language: Language, links: SupportLinks | undefined): string | null {
  if (!links) return null;
  const [first, second] = language === 'ru' ? [links.boosty, links.patreon] : [links.patreon, links.boosty];
  return first || second || null;
}

/** The support page for the language from the page's config */
export function siteSupportUrl(language: Language): string | null {
  return supportUrl(language, getSeoConfig()?.support);
}
