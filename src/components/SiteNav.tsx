import { RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router';
import { ChevronDown, Menu } from 'lucide-react';
import { t, TranslationKey, useLanguage } from '../i18n';
import { withLang } from '../routing';

const LINKS: { path: string; label: TranslationKey }[] = [
  { path: '/analysis', label: 'nav.analysis' },
  { path: '/play', label: 'nav.play' },
  { path: '/openings', label: 'nav.openings' },
  { path: '/profile', label: 'nav.profile' },
  { path: '/animations', label: 'nav.animations' },
];

const TAB = 'px-3 py-1 rounded-md text-sm font-medium transition-colors whitespace-nowrap';
const tab = ({ isActive }: { isActive: boolean }) => `${TAB} ${isActive ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white'}`;
const BAR = 'flex gap-0.5 p-0.5 bg-gray-800 rounded-lg';

/** The gap between the header's right-hand controls (Root: gap-1.5) */
const RIGHT_GAP = 6;

/**
 * Whether the header's screen tabs fit: all of them in the room the header leaves (the box of
 * `NavTabs`), otherwise all collapsed into one menu button in the right corner (`NavMenu`; never
 * some of each). Measured on an invisible copy of the full bar, again on every resize and language
 * change (the labels' widths differ by language). While collapsed the button's own
 * width counts as room too, as it goes away when the tabs show.
 */
export function useNavFit() {
  useLanguage();
  const boxRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLElement>(null);
  const [fits, setFits] = useState(true);

  const check = useRef(() => {});
  check.current = () => {
    const box = boxRef.current;
    const measure = measureRef.current;
    if (!box || !measure) return;
    const menu = menuRef.current;
    const room = box.clientWidth + (menu ? menu.offsetWidth + RIGHT_GAP : 0);
    setFits(measure.offsetWidth <= room);
  };
  // After every render of the header (the language, the tabs or the menu changed what is there),
  // before paint, so the wrong form never shows
  useLayoutEffect(() => check.current());
  useEffect(() => {
    const run = () => check.current();
    // The box's width changes with the window, and with the header's other contents
    const resize = new ResizeObserver(run);
    if (boxRef.current) resize.observe(boxRef.current);
    window.addEventListener('resize', run);
    // The web font changes the labels' widths once it has loaded
    document.fonts?.ready.then(run).catch(() => {});
    return () => {
      resize.disconnect();
      window.removeEventListener('resize', run);
    };
  }, []);

  return { fits, boxRef, measureRef, menuRef };
}

/** The tabs, left in the header, when they fit; the box is the room they may take */
export function NavTabs({ fits, boxRef, measureRef }: Pick<ReturnType<typeof useNavFit>, 'fits' | 'boxRef' | 'measureRef'>) {
  return (
    <div ref={boxRef} className="relative flex-1 min-w-0 flex items-center">
      {/* The full bar, invisible, only to measure it; clipped, so it never widens the page */}
      <div aria-hidden className="absolute inset-0 overflow-hidden invisible pointer-events-none">
        <div ref={measureRef} className={`${BAR} w-max`}>
          {LINKS.map(({ path, label }) => (
            <span key={path} className={TAB}>
              {t(label)}
            </span>
          ))}
        </div>
      </div>
      {fits && (
        <nav className={BAR} aria-label={t('nav.screens')}>
          {LINKS.map(({ path, label }) => (
            <NavLink key={path} to={withLang(path)} className={tab}>
              {t(label)}
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  );
}

/**
 * The tabs collapsed, in the header's right corner: a button opening a list of them. Closes on a
 * choice, outside click or Escape.
 */
export function NavMenu({ menuRef }: { menuRef: RefObject<HTMLElement> }) {
  useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = menuRef;
  const buttonRef = useRef<HTMLButtonElement>(null);
  const location = useLocation();

  // A choice navigates: close
  useEffect(() => setIsOpen(false), [location.pathname]);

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
    <nav ref={rootRef} className="relative" aria-label={t('nav.screens')}>
      <button
        ref={buttonRef}
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
        className="flex items-center gap-1.5 px-2.5 py-1.5 bg-gray-800 hover:bg-gray-700 rounded-lg text-sm font-medium text-gray-300 hover:text-white transition-colors"
      >
        <Menu className="w-4 h-4" aria-hidden />
        {t('nav.menu')}
        <ChevronDown className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {isOpen && (
        <div className="absolute right-0 top-full mt-1 z-30 min-w-44 p-1 bg-gray-800 border border-gray-700 rounded-lg shadow-xl flex flex-col gap-0.5">
          {LINKS.map(({ path, label }) => (
            <NavLink key={path} to={withLang(path)} onClick={() => setIsOpen(false)} className={(state) => `${tab(state)} block py-2`}>
              {t(label)}
            </NavLink>
          ))}
        </div>
      )}
    </nav>
  );
}
