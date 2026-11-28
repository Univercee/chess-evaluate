import { KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { LANGUAGES, setLanguage, t, useLanguage } from '../i18n';
import { Flag } from './Flag';
import { goal } from '../analytics';

interface LanguageSwitcherProps {
  className?: string;
}

/**
 * Dropdown for the UI language: the current flag and code, opening a list of languages.
 * Closes on outside click, Escape or a choice; ↑/↓ move between the options.
 */
export function LanguageSwitcher({ className = '' }: LanguageSwitcherProps) {
  const language = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = LANGUAGES.find((l) => l.code === language) ?? LANGUAGES[0];

  useEffect(() => {
    if (!isOpen) return;
    // Focus the current language when the list opens
    optionRefs.current[LANGUAGES.findIndex((l) => l.code === language)]?.focus();
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setIsOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [isOpen, language]);

  const close = () => {
    setIsOpen(false);
    buttonRef.current?.focus();
  };

  const onListKeyDown = (e: KeyboardEvent) => {
    const index = optionRefs.current.findIndex((el) => el === document.activeElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      optionRefs.current[(index + step + LANGUAGES.length) % LANGUAGES.length]?.focus();
    } else if (e.key === 'Tab') {
      setIsOpen(false);
    }
  };

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        ref={buttonRef}
        onClick={() => setIsOpen((open) => !open)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        className="flex items-center gap-2 px-2.5 py-1.5 bg-gray-800 hover:bg-gray-700 rounded-lg text-sm font-medium text-white transition-colors"
      >
        <Flag language={current.code} />
        {/* The accessible name starts with the visible label ("EN"), as voice control expects */}
        <span>{current.label}</span>
        <span className="sr-only">
          {' '}
          ({t('app.language')}: {current.name})
        </span>
        <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <div
          role="listbox"
          aria-label={t('app.language')}
          onKeyDown={onListKeyDown}
          className="absolute right-0 mt-1 z-30 min-w-40 p-1 bg-gray-800 border border-gray-700 rounded-lg shadow-xl"
        >
          {LANGUAGES.map(({ code, name }, i) => (
            <button
              key={code}
              ref={(el) => (optionRefs.current[i] = el)}
              role="option"
              aria-selected={language === code}
              lang={code}
              onClick={() => {
                if (code !== language) goal('language', { lang: code });
                setLanguage(code);
                close();
              }}
              className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-sm text-left text-gray-200 hover:bg-gray-700 focus:bg-gray-700 outline-none"
            >
              <Flag language={code} />
              <span className="flex-1">{name}</span>
              {language === code && <Check className="w-4 h-4 text-amber-500" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
