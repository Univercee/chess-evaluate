import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, BarChart3, Bot, Cpu, Download, ExternalLink, Heart, ListChecks, ShieldCheck } from 'lucide-react';
import { MOVE_CLASS_ORDER, MoveClassBadge, MOVE_CLASS_META, moveClassTextColor } from '../components/MoveClassBadge';
import { AnalyzeCta } from '../components/AnalyzeCta';
import { ANIMATED_CLASSES } from '../components/MoveIcon';
import { getLanguage, t, TranslationKey, useLanguage } from '../i18n';
import type { MoveClass } from '../review/evaluation';
import { withLang } from '../routing';
import { siteSupportUrl } from '../support';

import { ShowcaseGamePlaceholder, ShowcaseShadePlaceholder } from './ShowcasePlaceholder';

/** The game with its board and effects, and Shade: a chunk of their own, so the page shows without waiting for it */
type Showcase = typeof import('./ShowcaseGame');

/** The moments of the showcase game explained next to the board */
const MOMENTS: { moveClass: MoveClass; title: TranslationKey; text: TranslationKey }[] = [
  { moveClass: 'brilliant', title: 'landing.brilliantTitle', text: 'landing.brilliantText' },
  { moveClass: 'blunder', title: 'landing.blunderTitle', text: 'landing.blunderText' },
];

const FEATURES: { icon: typeof Cpu; title: TranslationKey; text: TranslationKey }[] = [
  { icon: Download, title: 'landing.importTitle', text: 'landing.importText' },
  { icon: Cpu, title: 'landing.engineTitle', text: 'landing.engineText' },
  { icon: ListChecks, title: 'landing.reviewTitle', text: 'landing.reviewText' },
  { icon: Bot, title: 'landing.playTitle', text: 'landing.playText' },
  { icon: BarChart3, title: 'landing.profileTitle', text: 'landing.profileText' },
  { icon: ShieldCheck, title: 'landing.privateTitle', text: 'landing.privateText' },
];

const STEPS: TranslationKey[] = ['landing.step1', 'landing.step2', 'landing.step3'];

const secondaryButton = 'inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-gray-700 hover:bg-gray-600 text-white font-medium transition-colors';

/**
 * Home page: what the site does, with the review's animations front and center. A famous game plays
 * itself with the review's move effects (ShowcaseGame), next to Shade commenting on it as in a review and
 * what a brilliant move and a blunder are (highlighted while one is shown); then the move classes, the features and how it works. The
 * page's h1 is above it (Root). Under the top buttons, a card asking to support the project.
 */
export function LandingScreen({ hidden = false }: { hidden?: boolean }) {
  useLanguage();
  const [shownClass, setShownClass] = useState<MoveClass | null>(null);
  const [shownIndex, setShownIndex] = useState(0);
  // Loaded once the page is shown (not when the site was opened on another one), and tried again each time
  // it is shown after a failure
  const [showcase, setShowcase] = useState<Showcase | null>(null);
  const [showcaseFailed, setShowcaseFailed] = useState(false);
  useEffect(() => {
    if (hidden || showcase) return;
    setShowcaseFailed(false);
    import('./ShowcaseGame').then(setShowcase, () => setShowcaseFailed(true));
  }, [hidden, showcase]);
  const support = siteSupportUrl(getLanguage());
  return (
    <div hidden={hidden} className="w-full max-w-5xl flex flex-col gap-14 pb-4 text-gray-300">
      {/* Intro and the three ways in */}
      <section className="flex flex-col items-center text-center gap-5">
        <p className="max-w-2xl text-base sm:text-lg text-gray-300">{t('landing.tagline')}</p>
        <div className="flex flex-wrap justify-center gap-3">
          <AnalyzeCta label="landing.ctaPosition" />
          <Link to={withLang('/openings')} className={secondaryButton}>
            {t('landing.ctaOpenings')}
          </Link>
          <Link to={withLang('/animations')} className={secondaryButton}>
            {t('nav.animations')}
          </Link>
        </div>
        <p className="text-sm text-gray-500">{t('landing.facts')}</p>
      </section>

      {/* Support: Boosty for Russian, Patreon for the other languages (siteSupportUrl, from
          seo.defaults.json; no card without one); secondary, so it doesn't compete with the main button above */}
      {support && (
        <section
          aria-labelledby="landing-support"
          className="flex flex-col sm:flex-row items-center gap-4 sm:gap-6 bg-gray-800/40 border border-gray-700/60 rounded-xl p-5 sm:px-6 text-center sm:text-left"
        >
          <Heart className="shrink-0 w-7 h-7 text-glow" aria-hidden />
          <div className="flex-1">
            <h2 id="landing-support" className="text-lg font-display font-bold text-white">
              {t('landing.supportTitle')}
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-gray-400">{t('landing.supportText')}</p>
          </div>
          <a href={support} target="_blank" rel="noopener" className={`${secondaryButton} shrink-0`}>
            {t('footer.support')}
            <ExternalLink className="w-4 h-4" aria-hidden />
          </a>
        </section>
      )}

      {/* The animations */}
      <section aria-labelledby="landing-showcase" className="flex flex-col gap-6">
        <div className="text-center">
          <h2 id="landing-showcase" className="text-2xl font-display font-bold tracking-wide text-white">
            {t('landing.showcaseTitle')}
          </h2>
          <p className="mt-2 max-w-2xl mx-auto text-gray-400">{t('landing.showcaseText')}</p>
        </div>
        {/* From lg: the board's column is as wide as the board (sized by the window's height,
            ShowcaseGame), the cards fill the rest, so the row spans the page like the blocks below.
            Shade, commenting on the move shown, is above the board where they stack (below lg), as on
            the analysis screen, and at the top of the cards' column from lg: one element the grid places */}
        <div className="grid lg:grid-cols-[auto_minmax(16rem,1fr)] lg:grid-rows-[auto_1fr] gap-x-6 gap-y-4 items-start">
          <div className="w-full max-w-[480px] mx-auto lg:max-w-none lg:col-start-2 lg:row-start-1">
            {showcase ? <showcase.ShowcaseShade index={shownIndex} /> : <ShowcaseShadePlaceholder />}
          </div>
          {/* The board spans the card edge to edge, at its top (below lg the card is at most 480px
              wide, as the board); the blunder's barrier rises past it, over the card's edges */}
          <div className="w-full max-w-[480px] mx-auto lg:max-w-none lg:col-start-1 lg:row-start-1 lg:row-span-2 bg-gray-800/70 border border-gray-700/60 rounded-xl pb-5">
            {showcase ? (
              <showcase.ShowcaseGame onClassShown={setShownClass} onMoveShown={setShownIndex} />
            ) : (
              <ShowcaseGamePlaceholder failed={showcaseFailed} />
            )}
          </div>
          {/* The two moments: under the board (below lg) as wide as its card, else under Shade */}
          <div className="w-full max-w-[480px] mx-auto lg:max-w-none lg:col-start-2 lg:row-start-2 flex flex-col gap-4">
            {MOMENTS.map((moment) => {
              const isShown = shownClass === moment.moveClass;
              return (
                <article
                  key={moment.moveClass}
                  className="rounded-xl p-5 border transition-colors duration-500 bg-gray-800/70"
                  style={{ borderColor: isShown ? MOVE_CLASS_META[moment.moveClass].color : 'rgba(55, 65, 81, 0.6)' }}
                >
                  <div className="flex items-center gap-2">
                    <MoveClassBadge moveClass={moment.moveClass} size={22} animated={isShown} />
                    <h3 className="text-lg font-display font-bold" style={{ color: moveClassTextColor(moment.moveClass) }}>
                      {t(moment.title)}
                    </h3>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-gray-400">{t(moment.text)}</p>
                </article>
              );
            })}
          </div>
        </div>

        {/* Every class the review gives, with its icon */}
        <div className="bg-gray-800/40 rounded-xl p-5">
          <h3 className="text-center text-base font-semibold text-white">{t('landing.classesTitle')}</h3>
          <ul className="mt-4 flex flex-wrap justify-center gap-x-6 gap-y-4">
            {MOVE_CLASS_ORDER.map((moveClass) => (
              <li key={moveClass} className="flex items-center gap-2 text-sm text-gray-300">
                <MoveClassBadge moveClass={moveClass} size={20} animated={ANIMATED_CLASSES.includes(moveClass)} />
                {t(MOVE_CLASS_META[moveClass].label)}
              </li>
            ))}
          </ul>
          <p className="mt-5 text-center">
            <Link to={withLang('/animations')} className="inline-flex items-center gap-1.5 text-sm font-medium text-glow hover:text-paper transition-colors">
              {t('landing.allAnimations')}
              <ArrowRight className="w-4 h-4" aria-hidden />
            </Link>
          </p>
        </div>
      </section>

      {/* What the site does */}
      <section aria-labelledby="landing-features" className="flex flex-col gap-6">
        <h2 id="landing-features" className="text-center text-2xl font-display font-bold tracking-wide text-white">
          {t('landing.featuresTitle')}
        </h2>
        <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <li key={title} className="bg-gray-800/70 border border-gray-700/60 rounded-xl p-5">
              <Icon className="w-6 h-6 text-glow" aria-hidden />
              <h3 className="mt-3 font-semibold text-white">{t(title)}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-gray-400">{t(text)}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* How it works, then the way in again */}
      <section aria-labelledby="landing-steps" className="flex flex-col items-center gap-6">
        <h2 id="landing-steps" className="text-2xl font-display font-bold tracking-wide text-white">
          {t('landing.stepsTitle')}
        </h2>
        <ol className="grid md:grid-cols-3 gap-4 w-full">
          {STEPS.map((step, i) => (
            <li key={step} className="flex gap-3 bg-gray-800/40 rounded-xl p-5">
              <span className="shrink-0 w-8 h-8 rounded-full bg-gray-700 text-white font-semibold flex items-center justify-center">{i + 1}</span>
              <p className="text-sm leading-relaxed text-gray-300">{t(step)}</p>
            </li>
          ))}
        </ol>
        <div className="flex flex-col items-center gap-3 mt-2">
          <p className="text-lg font-display font-bold text-white">{t('landing.finalTitle')}</p>
          <AnalyzeCta />
        </div>
      </section>
    </div>
  );
}
