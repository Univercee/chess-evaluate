import { NavLink } from 'react-router';
import { getLanguage, t } from '../i18n';
import { getSeoConfig, getSeoTexts, SeoPage } from '../seo';
import { parseSeoText, SeoBlock } from '../seoText';
import { withLang } from '../routing';
import { siteSupportUrl } from '../support';

/**
 * The page's text at the bottom (intro + text from the SEO config, in the current language): the
 * same content the static HTML has for crawlers without JS. Edited in seo.defaults.json.
 */
export function SeoContent({ page, legal = false, withHeading = false }: { page: SeoPage; legal?: boolean; withHeading?: boolean }) {
  const texts = getSeoTexts(page, getLanguage());
  if (!texts) return null;
  return (
    // On a legal page the text is the page itself: right under the heading and easier to read
    <section className={`w-full max-w-3xl text-sm leading-relaxed ${legal ? 'text-gray-300' : 'mt-8 text-gray-400'}`}>
      {/* The screens' h1 is here; the other pages have it on top (Root) */}
      {withHeading && <h1 className="mb-3 text-lg sm:text-xl font-display font-bold tracking-wide text-gray-100">{texts.heading}</h1>}
      <p>{texts.intro}</p>
      <SeoBlocks blocks={parseSeoText(texts.text)} />
    </section>
  );
}

/** Blocks of an SEO text (`parseSeoText`): "## " headings, paragraphs, lists */
export function SeoBlocks({ blocks }: { blocks: SeoBlock[] }) {
  return (
    <>
      {blocks.map((block, i) => {
        if (block.type === 'heading') {
          return (
            <h2 key={i} className="mt-6 mb-2 text-base font-semibold text-gray-200">
              {block.text}
            </h2>
          );
        }
        if (block.type === 'paragraph') {
          return (
            <p key={i} className="mt-3">
              {block.text}
            </p>
          );
        }
        const List = block.ordered ? 'ol' : 'ul';
        return (
          <List key={i} className={`mt-3 pl-5 space-y-1 ${block.ordered ? 'list-decimal' : 'list-disc'}`}>
            {block.items.map((item, j) => (
              <li key={j}>{item}</li>
            ))}
          </List>
        );
      })}
    </>
  );
}

/** The page's intro under its heading, for a page that starts with it (the animations page) */
export function SeoIntro({ page }: { page: SeoPage }) {
  const intro = getSeoTexts(page, getLanguage())?.intro;
  if (!intro) return null;
  return <p className="w-full max-w-3xl -mt-1 text-center text-sm leading-relaxed text-gray-400">{intro}</p>;
}

/** Site footer: name and tagline, links to every page (the legal ones too), and the analytics choice when Metrica is on */
export function SiteFooter({ onPrivacy }: { onPrivacy?: () => void }) {
  const siteName = getSeoConfig()?.siteName || t('app.title');
  const link = 'hover:text-gray-200 transition-colors';
  const support = siteSupportUrl(getLanguage());
  return (
    <footer className="w-full max-w-3xl mt-6 pt-4 border-t border-gray-700/60 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs text-gray-500">
      <p>
        <span className="text-gray-400">
          © {new Date().getFullYear()} {siteName}
        </span>{' '}
        · {t('footer.tagline')} <span title={t('footer.version')}>v{__APP_VERSION__}</span>
      </p>
      <nav aria-label={t('footer.links')} className="flex flex-wrap gap-x-4 gap-y-1">
        <NavLink to={withLang('/')} end className={link}>
          {t('nav.home')}
        </NavLink>
        <NavLink to={withLang('/analysis')} className={link}>
          {t('nav.analysis')}
        </NavLink>
        <NavLink to={withLang('/play')} className={link}>
          {t('nav.play')}
        </NavLink>
        <NavLink to={withLang('/openings')} className={link}>
          {t('nav.openings')}
        </NavLink>
        <NavLink to={withLang('/profile')} className={link}>
          {t('nav.profile')}
        </NavLink>
        <NavLink to={withLang('/animations')} className={link}>
          {t('nav.animations')}
        </NavLink>
        <NavLink to={withLang('/privacy')} className={link}>
          {t('footer.privacyPolicy')}
        </NavLink>
        <NavLink to={withLang('/terms')} className={link}>
          {t('footer.terms')}
        </NavLink>
        {support && (
          <a href={support} target="_blank" rel="noopener" className={`${link} text-gray-300`}>
            {t('footer.support')}
          </a>
        )}
        {onPrivacy && (
          <button onClick={onPrivacy} className={`${link} underline underline-offset-2`}>
            {t('privacy.link')}
          </button>
        )}
      </nav>
    </footer>
  );
}
