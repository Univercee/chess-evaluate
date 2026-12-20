import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import { t, TranslationKey, useLanguage } from '../i18n';
import { withLang } from '../routing';

/**
 * "Analyze a game", the site's main way in (home page, animations page): styled as the brilliant
 * move's badge without its "!!": the disc's teal gradient with a light rim, a pulsing glow and a
 * shine sweeping across (`.cta-brilliant` in index.css; transform and opacity only, still with
 * reduced motion). Hover lightens the face, and turns the glow strong and steady. The gradient stays dark where the text is, so white text keeps 4.5:1.
 */
export function AnalyzeCta({ label = 'landing.ctaAnalyze' }: { label?: TranslationKey }) {
  useLanguage();
  return (
    <Link to={withLang('/analysis')} className="cta-brilliant inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-white font-semibold">
      <span className="cta-glow" aria-hidden />
      <span className="cta-glow-hover" aria-hidden />
      <span className="cta-shine" aria-hidden>
        <span />
      </span>
      <span className="relative">{t(label)}</span>
      <ArrowRight className="relative w-4 h-4" aria-hidden />
    </Link>
  );
}
