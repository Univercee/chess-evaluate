import { useEffect, useRef, useState } from 'react';
import { Settings } from 'lucide-react';
import { goal, sendMotionParams } from '../analytics';
import { t, TranslationKey, useLanguage } from '../i18n';
import { setMotionChoice, useMotion } from '../motion';
import { setThemeChoice, ThemeChoice, useTheme } from '../theme';
import { LanguageSwitcher } from './LanguageSwitcher';
import { MoveFxSwitch } from './MoveFxSwitch';
import { SmallSwitch } from './SmallSwitch';
import { SoundSwitch } from './SoundSwitch';

/**
 * The settings menu, a gear button right of the language switcher: the theme, move animations, sound, and
 * (only while the device asks for reduced motion) animations anyway.
 * Below sm it also holds the language switcher, which doesn't fit in the header there.
 * Closes on outside click or Escape.
 */
const THEME_CHOICES: { value: ThemeChoice; label: TranslationKey }[] = [
  { value: 'system', label: 'theme.system' },
  { value: 'dark', label: 'theme.dark' },
  { value: 'light', label: 'theme.light' },
];

/** The theme: as the device asks, dark or light, three buttons of equal width */
function ThemeChoices() {
  const { choice } = useTheme();
  return (
    <div className="px-3 pb-2 mb-1 border-b border-gray-700 flex flex-col gap-1.5">
      <span id="settings-theme" className="text-xs text-gray-400">
        {t('settings.theme')}
      </span>
      <div role="group" aria-labelledby="settings-theme" className="grid grid-cols-3 gap-1 p-0.5 bg-gray-900 rounded-md">
        {THEME_CHOICES.map(({ value, label }) => (
          <button
            key={value}
            onClick={() => setThemeChoice(value)}
            aria-pressed={choice === value}
            className={`min-w-0 px-1 py-1 rounded text-xs leading-tight transition-colors ${
              choice === value ? 'bg-steel-blue text-on-accent' : 'text-gray-400 hover:text-white hover:bg-gray-700'
            }`}
          >
            {t(label)}
          </button>
        ))}
      </div>
    </div>
  );
}

export function SettingsMenu() {
  useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const motion = useMotion();

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setIsOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setIsOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [isOpen]);

  return (
    // Not positioned itself: the panel is placed by the header's right-hand group (Root), so it opens
    // from the screen's edge, also when the tabs' menu stands right of the gear
    <div ref={rootRef}>
      <button
        ref={buttonRef}
        onClick={() => setIsOpen((open) => !open)}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label={t('settings.title')}
        title={t('settings.title')}
        className="flex items-center p-1.5 bg-gray-800 hover:bg-gray-700 rounded-lg text-gray-300 hover:text-white transition-colors"
      >
        <Settings className="w-5 h-5" aria-hidden />
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label={t('settings.title')}
          className="absolute right-0 top-full mt-1 z-30 w-64 max-w-[calc(100vw-2rem)] py-2 bg-gray-800 border border-gray-700 rounded-lg shadow-xl flex flex-col gap-1"
        >
          <div className="sm:hidden flex items-center justify-between gap-2 px-3 pb-2 mb-1 border-b border-gray-700 text-xs text-gray-400">
            <span>{t('app.language')}</span>
            <LanguageSwitcher />
          </div>
          <ThemeChoices />
          <MoveFxSwitch />
          <SoundSwitch />
          {motion.system && (
            <div className="mt-1 pt-2 border-t border-gray-700">
              <SmallSwitch
                label={t('motion.override')}
                isOn={motion.choice === 'animate'}
                onChange={(on) => {
                  const choice = on ? 'animate' : 'reduce';
                  setMotionChoice(choice);
                  goal('motion_choice', { choice, from: 'settings' });
                  sendMotionParams();
                }}
              />
              <p className="px-3 text-xs text-gray-500">{t('motion.overrideHint')}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
