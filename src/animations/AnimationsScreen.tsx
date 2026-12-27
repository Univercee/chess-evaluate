import { useCallback, useState } from 'react';
import type { PieceSymbol } from 'chess.js';
import { MOVE_CLASS_META, MoveClassBadge } from '../components/MoveClassBadge';
import { PieceIcon, pieceName } from '../components/PieceIcon';
import { showToast, Toasts } from '../components/Toast';
import { ChoiceChange, choosableClasses, PIECES, setChoice } from '../fx/choice';
import { EFFECT_META, PACKS } from '../fx/packs';
import { DEFAULT_PACK, setFxChoices, setFxLevel, useFxSettings } from '../fx/prefs';
import type { MoveClass } from '../review/evaluation';
import { goal, sendMotionParams } from '../analytics';
import { AnalyzeCta } from '../components/AnalyzeCta';
import { SeoBlocks } from '../components/SeoContent';
import { getLanguage, getLocale, t, useLanguage } from '../i18n';
import { setMotionChoice, useMotion } from '../motion';
import { getSeoTexts } from '../seo';
import { parseSeoText, SeoBlock } from '../seoText';
import { useSoundSettings } from '../sound/prefs';
import { DEMOS, effectPieces, pieceStates } from './demos';
import { EffectDemo, pieceFor } from './EffectDemo';

const CLASSES = choosableClasses();
/** Pieces after "for" (Russian: genitive) */
const pieceList = (pieces: PieceSymbol[]) => pieces.map(pieceFor).join(', ');
/** Pieces as a list (nominative, in lower case) */
const pieceNames = (pieces: PieceSymbol[]) => pieces.map((piece) => pieceName(piece).toLocaleLowerCase(getLocale())).join(', ');
const effectName = (id: string) => t(EFFECT_META[id].label);

/** The notification for a choice: what the animation plays for now, and what it took over from */
function choiceToast(effect: string, moveClass: MoveClass, changes: ChoiceChange[], remove: boolean): string[] {
  if (changes.length === 0) return [t('animations.toastSame')];
  const cls = t(MOVE_CLASS_META[moveClass].label);
  const pieces = pieceNames(changes.map((change) => change.piece));
  if (remove) return [t('animations.toastRemoved').replace('{animation}', effectName(effect)), t('animations.toastNone').replace('{class}', cls).replace('{pieces}', pieces)];
  const lines = [t('animations.toastSet').replace('{animation}', effectName(effect)), t('animations.toastPieces').replace('{class}', cls).replace('{pieces}', pieces)];
  // The animations that played for those pieces before
  const replaced = [...new Set(changes.map((change) => change.from).filter((from): from is string => from !== null))];
  for (const other of replaced) {
    const from = changes.filter((change) => change.from === other).map((change) => change.piece);
    lines.push(t('animations.toastReplaced').replace('{animation}', effectName(other)).replace('{pieces}', pieceList(from)));
  }
  return lines;
}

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
  const [playing, setPlaying] = useState<string | null>(null);
  const { soundOn } = useSoundSettings();
  const motion = useMotion();
  const fxSettings = useFxSettings();
  const pack = PACKS[fxSettings.pack] ?? PACKS[DEFAULT_PACK];
  const [classFilter, setClassFilter] = useState<MoveClass | null>(null);
  const [pieceFilter, setPieceFilter] = useState<PieceSymbol | null>(null);
  const demos = DEMOS.filter(
    ({ moveClass, effect }) => (!classFilter || moveClass === classFilter) && (!pieceFilter || effectPieces(moveClass, effect).includes(pieceFilter))
  );
  const choose = (effect: string, moveClass: MoveClass, pieces: PieceSymbol[], remove: boolean) => {
    const { choices, changes } = setChoice(pack, fxSettings.choices, remove ? null : effect, moveClass, pieces);
    setFxChoices(choices);
    showToast(choiceToast(effect, moveClass, changes, remove));
    goal('fx_choice', { effect, class: moveClass, scope: remove ? 'remove' : pieces.length > 1 ? 'all' : 'piece' });
  };
  const stop = useCallback(() => setPlaying(null), []);
  const { lead, rest } = splitLead(parseSeoText(getSeoTexts('animations', getLanguage())?.text ?? ''));
  const chip = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-sm transition-colors';
  const chipOn = 'border-glow bg-gray-700 text-white';
  const chipOff = 'border-gray-700 text-gray-300 hover:bg-gray-700';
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

      {/* The choice is kept while animations are off, but nothing plays */}
      {fxSettings.level === 'off' && (
        <p className="flex flex-wrap items-center justify-center gap-2 text-sm text-gray-400">
          {t('animations.offHint')}
          <button onClick={() => setFxLevel('all')} className={control}>
            {t('animations.turnOn')}
          </button>
        </p>
      )}

      {/* Filter: the move's class and the piece */}
      <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3" aria-label={t('animations.filter')} role="group">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('animations.filterClass')}>
          <span className="mr-1 text-sm text-gray-400" aria-hidden>
            {t('animations.filterClass')}
          </span>
          {[null, ...CLASSES].map((cls) => (
            <button
              key={cls ?? 'all'}
              aria-pressed={classFilter === cls}
              onClick={() => { setClassFilter(cls); stop(); }}
              className={`${chip} ${classFilter === cls ? chipOn : chipOff}`}
            >
              {cls && <MoveClassBadge moveClass={cls} size={16} />}
              {cls ? t(MOVE_CLASS_META[cls].label) : t('animations.filterAll')}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label={t('animations.filterPiece')}>
          <span className="mr-1 text-sm text-gray-400" aria-hidden>
            {t('animations.filterPiece')}
          </span>
          <button aria-pressed={pieceFilter === null} onClick={() => { setPieceFilter(null); stop(); }} className={`${chip} ${pieceFilter === null ? chipOn : chipOff}`}>
            {t('animations.filterAll')}
          </button>
          {PIECES.map((piece) => (
            <button
              key={piece}
              aria-pressed={pieceFilter === piece}
              onClick={() => { setPieceFilter(piece); stop(); }}
              className={`${chip} !px-1 ${pieceFilter === piece ? chipOn : chipOff}`}
            >
              <PieceIcon piece={piece} size={20} />
            </button>
          ))}
        </div>
      </div>

      {demos.length === 0 && <p className="text-center text-sm text-gray-400">{t('animations.filterEmpty')}</p>}

      {/* One column on phones, two on tablets, three on desktops */}
      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
        {demos.map(({ moveClass, effect, without, example }) => (
          <EffectDemo
            key={effect}
            moveClass={moveClass}
            effect={effect}
            without={without}
            example={example}
            active={playing === effect}
            onStart={() => setPlaying(effect)}
            onDone={stop}
            sound={soundOn}
            pieces={pieceStates(moveClass, effect, fxSettings.choices, pack)}
            filterPiece={pieceFilter}
            onChoose={(pieces, remove) => choose(effect, moveClass, pieces, remove)}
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

      <Toasts />

      {/* The rest of the SEO text (how the animations are made), as on the other pages */}
      {rest.length > 0 && (
        <section className="w-full max-w-3xl self-center mt-4 text-sm leading-relaxed text-gray-400">
          <SeoBlocks blocks={rest} />
        </section>
      )}
    </div>
  );
}
