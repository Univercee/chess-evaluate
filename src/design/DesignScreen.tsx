import { ReactNode, useLayoutEffect, useState } from 'react';
import { Chessboard } from 'react-chessboard';
import { ChevronDown } from 'lucide-react';
import type { PieceSymbol } from 'chess.js';
import { AnalyzeCta } from '../components/AnalyzeCta';
import { MoveBadge } from '../components/BoardMoveBadge';
import { EvalGraph } from '../components/EvalGraph';
import { EvaluationBar } from '../components/EvaluationBar';
import { Flag } from '../components/Flag';
import { MOVE_CLASS_META, MOVE_CLASS_ORDER, MoveClassBadge, moveClassTextColor } from '../components/MoveClassBadge';
import { PieceIcon } from '../components/PieceIcon';
import { PlayerBar } from '../components/PlayerBar';
import { QUAKE_BOARD_BACKGROUND, QUAKE_BOARD_PROPS, QuakeSquare } from '../components/QuakeBoard';
import { SmallSwitch } from '../components/SmallSwitch';
import { TIME_CLASS_COLORS, TimeClassIcon, timeClassLabel } from '../components/TimeClassIcon';
import { showToast, Toasts } from '../components/Toast';
import { getLanguage, LANGUAGES, setLanguage, t, useLanguage } from '../i18n';
import { useMotion } from '../motion';
import { setThemeChoice, ThemeChoice, useTheme } from '../theme';
import type { MoveClass } from '../review/classify';
import { contrastRatio, TEXT_MIN_CONTRAST } from './contrast';

/*
 * The design page (/design, dev server only: main.tsx doesn't include it in a build). The brand's tokens,
 * its text pairs with their contrast, the type scale and the site's components in their states, for checking
 * the design by eye in one place. The page's own labels are English (a developer tool, not the product's UI);
 * the components show their real texts, in the language chosen at the top. Components are rendered with
 * hand-made props: nothing here runs an engine or calls an API.
 */

/** The brand's color tokens (index.css @theme). Literal class names, so Tailwind emits each variable */
const TOKENS: { name: string; swatch: string }[] = [
  { name: 'white', swatch: 'bg-white' },
  { name: 'gray-50', swatch: 'bg-gray-50' },
  { name: 'gray-100', swatch: 'bg-gray-100' },
  { name: 'gray-200', swatch: 'bg-gray-200' },
  { name: 'gray-300', swatch: 'bg-gray-300' },
  { name: 'gray-400', swatch: 'bg-gray-400' },
  { name: 'gray-500', swatch: 'bg-gray-500' },
  { name: 'gray-600', swatch: 'bg-gray-600' },
  { name: 'gray-700', swatch: 'bg-gray-700' },
  { name: 'gray-800', swatch: 'bg-gray-800' },
  { name: 'gray-900', swatch: 'bg-gray-900' },
  { name: 'gray-950', swatch: 'bg-gray-950' },
  { name: 'ink', swatch: 'bg-ink' },
  { name: 'ink-raised', swatch: 'bg-ink-raised' },
  { name: 'steel', swatch: 'bg-steel' },
  { name: 'fog', swatch: 'bg-fog' },
  { name: 'paper', swatch: 'bg-paper' },
  { name: 'blade', swatch: 'bg-blade' },
  { name: 'glow', swatch: 'bg-glow' },
  { name: 'steel-blue', swatch: 'bg-steel-blue' },
  { name: 'steel-blue-dark', swatch: 'bg-steel-blue-dark' },
  { name: 'on-accent', swatch: 'bg-on-accent' },
  { name: 'side-white', swatch: 'bg-side-white' },
  { name: 'side-white-dim', swatch: 'bg-side-white-dim' },
  { name: 'side-black', swatch: 'bg-side-black' },
  { name: 'side-black-raised', swatch: 'bg-side-black-raised' },
];

/**
 * Text on background pairs: the allowed ones must reach TEXT_MIN_CONTRAST (a red ratio is a broken token);
 * `avoid` ones are below it, shown so the rule stays visible (gray-500 only on gray-800 or darker)
 */
const PAIRS: { text: string; background: string; avoid?: boolean }[] = [
  { text: 'gray-100', background: 'gray-900' },
  { text: 'gray-100', background: 'gray-800' },
  { text: 'gray-300', background: 'gray-800' },
  { text: 'gray-400', background: 'gray-900' },
  { text: 'gray-400', background: 'gray-800' },
  { text: 'gray-400', background: 'gray-700' },
  { text: 'gray-500', background: 'gray-900' },
  { text: 'gray-500', background: 'gray-800' },
  // Main actions: text-on-accent on bg-steel-blue; secondary ones text-white (ink in the light theme) on gray-700
  { text: 'on-accent', background: 'steel-blue' },
  { text: 'on-accent', background: 'steel-blue-dark' },
  { text: 'white', background: 'gray-700' },
  { text: 'white', background: 'gray-600' },
  { text: 'glow', background: 'gray-900' },
  { text: 'glow', background: 'gray-800' },
  { text: 'gray-500', background: 'gray-700', avoid: true },
  { text: 'gray-500', background: 'gray-600', avoid: true },
];

/**
 * The tokens' values (and the move classes' text colors) as the page's CSS has them in the current theme,
 * read again when it changes
 */
function useTokenValues(theme: string): Record<string, string> {
  const [values, setValues] = useState<Record<string, string>>({});
  useLayoutEffect(() => {
    const style = getComputedStyle(document.documentElement);
    const read = (name: string) => style.getPropertyValue(name).trim();
    setValues({
      ...Object.fromEntries(TOKENS.map(({ name }) => [name, read(`--color-${name}`)])),
      ...Object.fromEntries(MOVE_CLASS_ORDER.map((moveClass) => [`mc-${moveClass}`, read(`--mc-text-${moveClass}`)])),
    });
  }, [theme]);
  return values;
}

/** The site's theme store, as the settings menu sets it */
const THEME_CHOICES: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
];

/** A row of toggle buttons (the page's own controls) */
function Segmented<T extends string>({ label, options, value, onChange }: {
  label: string;
  options: { value: T; label: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex items-center gap-1 p-1 bg-gray-800 rounded-md ring-1 ring-gray-700" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          onClick={() => onChange(option.value)}
          aria-pressed={value === option.value}
          className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium transition-colors ${
            value === option.value ? 'bg-steel-blue text-on-accent' : 'text-gray-400 hover:text-white'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

const PIECES: PieceSymbol[] = ['k', 'q', 'r', 'b', 'n', 'p'];
const TIME_CLASSES = Object.keys(TIME_CLASS_COLORS);

// A made-up game for the graph: White's chances drifting, a few marked moves
const GRAPH_WIN = Array.from({ length: 41 }, (_, ply) => 50 + 35 * Math.sin(ply / 6) * Math.min(1, ply / 10));
const GRAPH_CLASSES: (MoveClass | null)[] = GRAPH_WIN.slice(1).map((_, i) =>
  i === 7 ? 'brilliant' : i === 12 ? 'only' : i === 18 ? 'inaccuracy' : i === 24 ? 'mistake' : i === 30 ? 'miss' : i === 35 ? 'blunder' : 'good',
);

// The position after 1.e4 e5 2.Nf3 Nc6 3.Bb5, the last move marked
const BOARD_FEN = 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
// Narrower on a phone: room for the evaluation bar and the page padding
const BOARD_WIDTH = Math.min(320, window.innerWidth - 96);
const BOARD_STYLE = { borderRadius: '4px', boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5)', background: QUAKE_BOARD_BACKGROUND };
const NO_ARROWS: [] = [];

/** A contrast ratio, red below the text minimum */
function ContrastTag({ ratio }: { ratio: number | null }) {
  const pass = ratio !== null && ratio >= TEXT_MIN_CONTRAST;
  return (
    <span
      data-contrast={pass ? 'pass' : 'fail'}
      className={`ml-auto shrink-0 text-xs font-mono px-1.5 py-0.5 rounded ${pass ? 'bg-gray-900 text-gray-400' : 'bg-red-700 text-[#fff]'}`}
    >
      {ratio === null ? '?' : `${ratio.toFixed(1)}:1`}
    </span>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="w-full flex flex-col gap-3">
      <h2 className="font-display text-lg font-bold tracking-wide text-gray-100 border-b border-gray-700 pb-1">{title}</h2>
      {children}
    </section>
  );
}

/** A labelled sample: what is shown, and where the site uses it */
function Sample({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs text-gray-500">{label}</span>
      <div className={className}>{children}</div>
    </div>
  );
}

export function DesignScreen() {
  useLanguage();
  const motion = useMotion();
  const { choice: themeChoice, theme } = useTheme();
  const values = useTokenValues(theme);
  const [switches, setSwitches] = useState({ on: true, off: false });
  const [panelOpen, setPanelOpen] = useState(true);
  const [graphPly, setGraphPly] = useState(20);
  const reduced = motion.system && motion.choice !== 'animate';

  return (
    <div className="min-h-screen bg-gray-900 text-gray-100 flex flex-col items-center p-4 sm:p-8">
      <div className="w-full max-w-5xl flex flex-col gap-10">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-wide">Checkblade design</h1>
            <p className="text-sm text-gray-400">Tokens, text pairs and components. Dev server only.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented label="Theme" options={THEME_CHOICES} value={themeChoice} onChange={setThemeChoice} />
            <Segmented
              label="Language"
              options={LANGUAGES.map(({ code, label }) => ({
                value: code,
                label: (
                  <>
                    <Flag language={code} className="w-4 h-3" />
                    {label}
                  </>
                ),
              }))}
              value={getLanguage()}
              onChange={setLanguage}
            />
          </div>
        </header>
        {reduced && (
          <p className="text-sm text-gray-400 bg-gray-800 rounded-lg px-3 py-2">
            The device asks for reduced motion: the badges and effects below are still. The site's settings menu can turn
            animations back on.
          </p>
        )}

        <Section title="Color tokens">
          <ul className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3">
            {TOKENS.map(({ name, swatch }) => (
              <li key={name} className="flex items-center gap-2 min-w-0">
                <span className={`shrink-0 w-10 h-10 rounded-md ring-1 ring-gray-700 ${swatch}`} />
                <span className="min-w-0 flex flex-col">
                  <span className="text-sm truncate">{name}</span>
                  <span className="text-xs text-gray-500 font-mono">{values[name] || '…'}</span>
                </span>
              </li>
            ))}
          </ul>
        </Section>

        <Section title={`Text pairs (minimum ${TEXT_MIN_CONTRAST}:1)`}>
          <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {PAIRS.map(({ text, background, avoid = false }) => {
              const ratio = values[text] && values[background] ? contrastRatio(values[text], values[background]) : null;
              const pass = ratio !== null && ratio >= TEXT_MIN_CONTRAST;
              return (
                <li
                  key={`${text}/${background}`}
                  className="flex items-center justify-between gap-2 rounded-md px-3 py-2 ring-1 ring-gray-700"
                  style={{ background: values[background], color: values[text] }}
                >
                  <span className="text-sm">
                    {text} on {background}
                    {avoid && ' (not for text)'}
                  </span>
                  <span
                    data-contrast={avoid ? 'avoid' : pass ? 'pass' : 'fail'}
                    className={`shrink-0 text-xs font-mono px-1.5 py-0.5 rounded ${
                      avoid ? 'bg-gray-900 text-gray-400 line-through' : pass ? 'bg-gray-900 text-gray-100' : 'bg-red-700 text-[#fff]'
                    }`}
                  >
                    {ratio === null ? '?' : `${ratio.toFixed(1)}:1`}
                  </span>
                </li>
              );
            })}
          </ul>
        </Section>

        <Section title="Type">
          <div className="flex flex-col gap-2">
            <p className="font-display text-4xl font-bold tracking-wide">Tektur 4xl · 1-0 · +3.2</p>
            <p className="font-display text-2xl font-bold tracking-wide">Tektur 2xl, page heading</p>
            <p className="font-display text-lg font-bold tracking-wide">Tektur lg, section heading</p>
            <p className="text-base">Manrope base: the quick brown fox jumps over the lazy dog. Съешь же ещё этих мягких булок.</p>
            <p className="text-sm text-gray-300">Manrope sm, gray-300: panel text and move lists.</p>
            <p className="text-xs text-gray-400">Manrope xs, gray-400: labels, switches, hints.</p>
            <p className="text-xs text-gray-500">Manrope xs, gray-500: the darkest text allowed.</p>
            <p className="text-sm">中文回退到系统字体：国际象棋对局分析。</p>
          </div>
        </Section>

        <Section title="Buttons">
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 items-start">
            <Sample label="Main action (steel-blue)">
              <button className="w-full py-2 bg-steel-blue hover:bg-steel-blue-dark text-on-accent rounded-md font-medium transition-colors">
                {t('review.start')}
              </button>
            </Sample>
            <Sample label="Main action, disabled">
              <button
                disabled
                className="w-full py-2 bg-steel-blue hover:bg-steel-blue-dark disabled:bg-gray-700 disabled:text-gray-500 text-on-accent rounded-md font-medium transition-colors"
              >
                {t('review.start')}
              </button>
            </Sample>
            <Sample label="Secondary">
              <button className="w-full flex items-center justify-center gap-2 px-5 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg font-medium transition-colors">
                {t('nav.play')}
              </button>
            </Sample>
            <Sample label="AnalyzeCta, the one exception (home and animations pages)">
              <AnalyzeCta />
            </Sample>
            <Sample label="Focus ring (glow): tab here">
              <button className="px-3 py-1.5 rounded-md bg-gray-700 text-white outline-none focus-visible:ring-2 focus-visible:ring-glow">
                Focus me
              </button>
            </Sample>
            <Sample label="Notification (Toast)">
              <button
                onClick={() => showToast([t('review.brilliant'), t('review.blunder')])}
                className="px-3 py-1.5 rounded-md bg-gray-700 hover:bg-gray-600 text-white"
              >
                Show a toast
              </button>
            </Sample>
          </div>
        </Section>

        <Section title="Switches and panels">
          <div className="grid sm:grid-cols-2 gap-4 items-start">
            <div className="bg-gray-800 rounded-lg p-3 flex flex-col gap-2">
              <span className="text-xs text-gray-500">SmallSwitch: on, off, disabled</span>
              <SmallSwitch label={t('analysis.bestLines')} isOn={switches.on} onChange={(on) => setSwitches((s) => ({ ...s, on }))} />
              <SmallSwitch label={t('nav.animations')} isOn={switches.off} onChange={(off) => setSwitches((s) => ({ ...s, off }))} />
              <SmallSwitch label={t('nav.openings')} isOn={false} onChange={() => {}} disabled />
            </div>
            <div className="bg-gray-800 rounded-lg p-3 flex flex-col gap-2">
              <h2 className="text-sm text-gray-400">
                <button
                  onClick={() => setPanelOpen((open) => !open)}
                  aria-expanded={panelOpen}
                  className="max-w-full inline-flex items-center gap-1 text-left hover:text-white transition-colors"
                >
                  <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${panelOpen ? '' : '-rotate-90'}`} />
                  <span className="truncate">{t('analysis.bestLines')}</span>
                </button>
              </h2>
              {panelOpen && (
                <ul className="max-h-24 overflow-y-auto scrollbar-thin text-sm text-gray-300 flex flex-col gap-1 pr-1">
                  {['+0.35 e4 e5 Nf3 Nc6', '+0.28 d4 d5 c4 e6', '+0.21 Nf3 d5 g3 Nf6', '+0.18 c4 e5 Nc3 Nf6', '+0.12 g3 d5 Bg2'].map((line) => (
                    <li key={line} className="font-mono">
                      {line}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </Section>

        <Section title="Move classes (text color on a card)">
          <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {MOVE_CLASS_ORDER.map((moveClass) => (
              <li key={moveClass} className="flex items-center gap-2 bg-gray-800 rounded-lg px-3 py-2">
                <MoveClassBadge moveClass={moveClass} size={16} />
                <MoveClassBadge moveClass={moveClass} size={32} animated />
                <span className="text-sm font-medium" style={{ color: moveClassTextColor(moveClass) }}>
                  {t(MOVE_CLASS_META[moveClass].label)}
                </span>
                <ContrastTag ratio={values['gray-800'] ? contrastRatio(values[`mc-${moveClass}`], values['gray-800']) : null} />
              </li>
            ))}
          </ul>
        </Section>

        <Section title="Board">
          <div className="flex flex-wrap gap-6 items-start">
            <div className="flex gap-2">
              <EvaluationBar score={{ type: 'cp', value: 35 }} height={BOARD_WIDTH} currentMove="b" />
              <div className="flex flex-col gap-1.5">
                <PlayerBar player={{ color: 'b', username: 'BlackPlayer', rating: 1840 }} clock="4:12" />
                <div className="relative">
                  <Chessboard
                    id="design-board"
                    position={BOARD_FEN}
                    boardWidth={BOARD_WIDTH}
                    arePiecesDraggable={false}
                    customArrows={NO_ARROWS}
                    customSquare={QuakeSquare as any}
                    {...QUAKE_BOARD_PROPS}
                    customBoardStyle={BOARD_STYLE}
                  />
                  <MoveBadge square="b5" moveClass="best" boardWidth={BOARD_WIDTH} flipped={false} />
                </div>
                <PlayerBar
                  player={{ color: 'w', username: 'WhitePlayer', rating: 1912 }}
                  opening={{ eco: 'C60', name: 'Ruy Lopez' }}
                  clock="3:58"
                  isActive
                />
              </div>
            </div>
            <Sample label="Evaluation bar: +5, mate, Black ahead, results" className="flex gap-2">
              <EvaluationBar score={{ type: 'cp', value: 500 }} height={200} currentMove="w" />
              <EvaluationBar score={{ type: 'mate', value: 3 }} height={200} currentMove="w" />
              <EvaluationBar score={{ type: 'cp', value: 180 }} height={200} currentMove="b" />
              <EvaluationBar score={null} height={200} currentMove="w" result="1-0" />
              <EvaluationBar score={null} height={200} currentMove="w" result="1/2-1/2" />
              <EvaluationBar score={{ type: 'cp', value: 120 }} width={25} height={200} currentMove="w" />
            </Sample>
          </div>
        </Section>

        <Section title="Evaluation graph">
          <div className="max-w-md bg-gray-800 rounded-lg p-3">
            <EvalGraph whiteWin={GRAPH_WIN} classes={GRAPH_CLASSES} currentMoveIndex={graphPly} onJump={setGraphPly} />
          </div>
        </Section>

        <Section title="Icons">
          <div className="flex flex-wrap gap-8">
            <Sample label="Pieces (PieceIcon)" className="flex gap-2 bg-gray-800 rounded-lg p-2">
              {PIECES.map((piece) => (
                <PieceIcon key={piece} piece={piece} size={32} />
              ))}
            </Sample>
            <Sample label="Time classes" className="flex flex-wrap gap-3">
              {TIME_CLASSES.map((timeClass) => (
                <span key={timeClass} className="inline-flex items-center gap-1 text-xs text-gray-300">
                  <TimeClassIcon timeClass={timeClass} />
                  {timeClassLabel(timeClass)}
                </span>
              ))}
            </Sample>
            <Sample label="Flags" className="flex gap-2">
              {LANGUAGES.map(({ code }) => (
                <Flag key={code} language={code} />
              ))}
            </Sample>
          </div>
        </Section>
      </div>
      <Toasts />
    </div>
  );
}
