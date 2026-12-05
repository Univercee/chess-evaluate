import { useCallback, useState } from 'react';
import { goal, sendMotionParams } from '../analytics';
import { AnalyzeCta } from '../components/AnalyzeCta';
import { SeoBlocks } from '../components/SeoContent';
import { getLanguage, t, useLanguage } from '../i18n';
import { setMotionChoice, useMotion } from '../motion';
import type { MoveClass } from '../review/classify';
import { getSeoTexts } from '../seo';
import { parseSeoText, SeoBlock } from '../seoText';
import { useSoundSettings } from '../sound/prefs';
import { DEMOS } from './demos';
import { EffectDemo } from './EffectDemo';

/** The text's first section (up to its second heading) and the rest */
function splitLead(blocks: SeoBlock[]) {
  const second = blocks.findIndex((block, i) => i > 0 && block.type === 'heading');
  return second < 0 ? { lead: blocks, rest: [] } : { lead: blocks.slice(0, second), rest: blocks.slice(second) };
}

/**
 * The animations page (/animations): the review's big move effects, each on a small board with its
 * sound (when on in the settings menu), started by a button (browsers play sound only after a
 * gesture). One plays at a time. The page's h1 and intro are above it (Root); the SEO text's
 * first section is under the call to action at the end, the rest (how they are made) below it.
 */
export function AnimationsScreen() {
  useLanguage();
  const [playing, setPlaying] = useState<MoveClass | null>(null);
  const { soundOn } = useSoundSettings();
  const motion = useMotion();
  const stop = useCallback(() => setPlaying(null), []);
  const { lead, rest } = splitLead(parseSeoText(getSeoTexts('animations', getLanguage())?.text ?? ''));
  const control = 'inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-gray-700 hover:bg-gray-600 text-white text-sm transition-colors';

  return (
    <div className="w-full max-w-6xl flex flex-col gap-6 pb-4">
      {/* With reduced motion only the badge and the sound are left: offer the animations anyway */}
      {motion.reduced && (
        <p className="flex flex-wrap items-center justify-center gap-2 text-sm text-gray-400">
          {t('motion.overrideHint')}
          <button
            onClick={() => {
              setMotionChoice('animate');
              goal('motion_choice', { choice: 'animate', from: 'animations' });
              sendMotionParams();
            }}
            className={control}
          >
            {t('motion.animate')}
          </button>
        </p>
      )}

      {/* One column on phones, two on tablets, three on desktops */}
      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
        {DEMOS.map(({ moveClass, effect }) => (
          <EffectDemo
            key={moveClass}
            moveClass={moveClass}
            effect={effect}
            active={playing === moveClass}
            onStart={() => setPlaying(moveClass)}
            onDone={stop}
            sound={soundOn}
          />
        ))}
      </div>

      <div className="flex flex-col items-center gap-3 text-center">
        <p className="text-base font-semibold text-white">{t('animations.tryTitle')}</p>
        {/* The SEO text's first section (how the animations show on your own games), without its
            heading: the call to action is its heading here */}
        {lead.map((block, i) =>
          block.type === 'heading' ? null : (
            <p key={i} className="max-w-2xl text-sm leading-relaxed text-gray-400">
              {block.type === 'paragraph' ? block.text : block.items.join(' · ')}
            </p>
          )
        )}
        <AnalyzeCta />
      </div>

      {/* The rest of the SEO text (how the animations are made), as on the other pages */}
      {rest.length > 0 && (
        <section className="w-full max-w-3xl self-center mt-4 text-sm leading-relaxed text-gray-400">
          <SeoBlocks blocks={rest} />
        </section>
      )}
    </div>
  );
}
