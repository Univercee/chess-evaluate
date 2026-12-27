import { lazy, useEffect, useRef, useState } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router';
import lockupUrl from './assets/brand/lockup-dark.svg';
import markUrl from './assets/brand/mark-dark.svg';
import { LandingScreen } from './landing/LandingScreen';
import { LanguageSwitcher } from './components/LanguageSwitcher';
import { CookieBanner } from './components/CookieBanner';
import { MotionDialog } from './components/MotionDialog';
import { SettingsMenu } from './components/SettingsMenu';
import { NavMenu, NavTabs, useNavFit } from './components/SiteNav';
import { useMotion } from './motion';
import { SeoContent, SeoIntro, SiteFooter } from './components/SeoContent';
import { counterId, hit } from './analytics';
import { getSeoTexts, LEGAL_PAGES, pageForPath } from './seo';
import { getLanguage, setSeoPage, t, useLanguage } from './i18n';
import { withLang } from './routing';
import { LazyScreen } from './components/LazyScreen';
import type { OpenGameState } from './App';

// The analysis, Play (the bot), the openings and the profile (with its charts library) are separate chunks,
// loaded when first opened, so the other pages don't download them
const App = lazy(() => import('./App'));
const PlayScreen = lazy(() => import('./play/PlayScreen').then((m) => ({ default: m.PlayScreen })));
const OpeningsScreen = lazy(() => import('./openings/OpeningsScreen').then((m) => ({ default: m.OpeningsScreen })));
const ProfileScreen = lazy(() => import('./profile/ProfileScreen').then((m) => ({ default: m.ProfileScreen })));
// The animations page's boards are mounted only while it is open
const AnimationsScreen = lazy(() => import('./animations/AnimationsScreen').then((m) => ({ default: m.AnimationsScreen })));

/**
 * Page frame: header with the home link, the screen tabs and the language switcher, then the
 * current page: the home page (/, also for unknown paths), a screen (/analysis, /play, /openings, /profile), the
 * move animations (/animations), or a
 * legal page (/privacy, /terms: only its heading and text, from the SEO config).
 * The screens stay mounted on other routes (hidden), so the imported game and its review, the game
 * being played, the opening line or the collected profile survive switching tabs. Each mounts on its
 * first visit: its chunk isn't loaded and its worker doesn't start until needed.
 */
export function Root() {
  useLanguage();
  const location = useLocation();
  const page = pageForPath(location.pathname);
  const isAnalysis = page === 'analysis';
  const isProfile = page === 'profile';
  const isPlay = page === 'play';
  const isOpenings = page === 'openings';
  const isLegal = LEGAL_PAGES.includes(page);
  const isHome = page === 'home';
  const isAnimations = page === 'animations';
  const isScreen = isAnalysis || isPlay || isOpenings || isProfile;
  const nav = useNavFit();
  const atTop = useAtPageTop();
  const [analysisVisited, setAnalysisVisited] = useState(isAnalysis);
  // A game sent to the analysis (navigation state) is kept here, as the visitor may switch tabs before the
  // analysis has loaded and taken it
  const [openGame, setOpenGame] = useState<OpenGameState | null>(null);
  useEffect(() => {
    const state = location.state as OpenGameState | null;
    if (state?.importGame) setOpenGame(state);
  }, [location.state]);
  const [playVisited, setPlayVisited] = useState(isPlay);
  const [openingsVisited, setOpeningsVisited] = useState(isOpenings);
  const [profileVisited, setProfileVisited] = useState(isProfile);
  const [isPrivacyOpen, setIsPrivacyOpen] = useState(false);
  // The one-time reduced-motion question comes first; the cookie banner waits for it
  const motion = useMotion();
  const isMotionAsked = motion.system && motion.choice === null;
  // The first page view is sent when Metrica starts (initAnalytics); later ones on tab changes
  const isFirstPage = useRef(true);
  useEffect(() => {
    if (isAnalysis) setAnalysisVisited(true);
    if (isPlay) setPlayVisited(true);
    if (isOpenings) setOpeningsVisited(true);
    if (isProfile) setProfileVisited(true);
    // Document title, description and canonical follow the tab, then the page view is sent
    setSeoPage(page);
    if (isFirstPage.current) isFirstPage.current = false;
    else hit();
  }, [isAnalysis, isPlay, isOpenings, isProfile, page]);

  return (
    // overflow-x-clip: effects reaching past the board (BlunderCube) never add a horizontal scrollbar
    <div className="min-h-screen overflow-x-clip bg-gray-900 flex flex-col items-center p-4 gap-4">
      {/* The logo (home link) and the screen tabs on the left, language and settings on the right (and
          the tabs' menu, when they don't fit) */}
      {/* Sticky: it reaches past the page padding (-mx-4 -mt-4) so its solid background covers the page
          scrolling under it; transparent while the page is scrolled to the very top, the background fading
          in and out (a layer's opacity); no backdrop blur, a filter that is costly on phones */}
      <header className="sticky top-0 z-30 self-stretch -mx-4 -mt-4 -mb-2 px-4 pt-4 pb-2 flex items-center justify-between gap-2">
        <div
          aria-hidden
          data-header-bg
          className={`pointer-events-none absolute inset-0 -z-10 bg-gray-900 transition-opacity duration-200 ${atTop ? 'opacity-0' : 'opacity-100'}`}
        />
        <div className="flex-1 flex items-center gap-2 sm:gap-4 min-w-0">
          <NavLink to={withLang('/')} end className="shrink-0 rounded-md p-0.5" aria-label={t('nav.home')} title={t('nav.home')}>
            {/* The mark alone on narrow screens, mark and wordmark from sm up */}
            <img src={markUrl} alt="" width={28} height={28} className="h-7 w-7 sm:hidden" />
            <img src={lockupUrl} alt="" width={132} height={28} className="hidden sm:block h-7 w-auto" />
          </NavLink>
          <NavTabs fits={nav.fits} boxRef={nav.boxRef} measureRef={nav.measureRef} />
        </div>
        {/* relative: the settings panel opens from this group's right edge (the screen's) */}
        <div className="relative flex items-center gap-1.5 shrink-0">
          {/* Below sm the language is in the settings menu: logo, tabs, language and gear don't fit in 360px */}
          <LanguageSwitcher className="hidden sm:block" />
          <SettingsMenu />
          {/* The screen tabs collapsed when they don't fit, in the corner */}
          {!nav.fits && <NavMenu menuRef={nav.menuRef} />}
        </div>
      </header>
      {/* The page's heading from the SEO config (seo.defaults.json), in the current language. On the
          screens it is under the screen, over the text (SeoContent): the tab names the screen already,
          and the board gets the room */}
      {!isScreen && (
        <h1 className="w-full text-center text-lg sm:text-xl font-display font-bold tracking-wide text-gray-100">
          {getSeoTexts(page, getLanguage())?.heading || t('app.title')}
        </h1>
      )}
      {/* The animations page starts with its intro (what the cards are, how to play them) */}
      {isAnimations && <SeoIntro page={page} />}

      {/* The screens fill at least the rest of the first screen (what is above them: the header, and the
          heading where it is on top), so the text below starts under the fold and doesn't jump while a
          lazy screen loads (layout shift) */}
      <div
        className={`w-full flex flex-col items-center gap-4 ${
          isLegal ? '' : isScreen ? 'min-h-[calc(100svh-4rem)]' : 'min-h-[calc(100svh-6rem)]'
        }`}
      >
        <LandingScreen hidden={!isHome} />
        {analysisVisited && (
          <LazyScreen shown={isAnalysis}>
            <App hidden={!isAnalysis} openGame={openGame} />
          </LazyScreen>
        )}
        {playVisited && (
          <LazyScreen shown={isPlay}>
            <PlayScreen hidden={!isPlay} />
          </LazyScreen>
        )}
        {openingsVisited && (
          <LazyScreen shown={isOpenings}>
            <OpeningsScreen hidden={!isOpenings} />
          </LazyScreen>
        )}
        {isAnimations && (
          <LazyScreen shown>
            <AnimationsScreen />
          </LazyScreen>
        )}
        {profileVisited && (
          <LazyScreen shown={isProfile}>
            <ProfileScreen hidden={!isProfile} />
          </LazyScreen>
        )}
        {/* Former per-player profile addresses (/profile/chesscom/name) open the profile tab. The
            pattern needs a segment after /profile: "/profile/*" would also match /profile itself */}
        <Routes>
          <Route path="/profile/:rest/*" element={<Navigate to={withLang('/profile')} replace />} />
          <Route path="*" element={null} />
        </Routes>
      </div>
      {/* The animations page shows its intro under the heading and its text under the cards */}
      {!isAnimations && <SeoContent page={page} legal={isLegal} withHeading={isScreen} />}
      <SiteFooter onPrivacy={counterId() === null ? undefined : () => setIsPrivacyOpen(true)} />
      <MotionDialog />
      <CookieBanner isPrivacyOpen={isPrivacyOpen} setIsPrivacyOpen={setIsPrivacyOpen} hidden={isMotionAsked} />
    </div>
  );
}

/** Whether the page is scrolled to the very top (re-renders only when that changes) */
function useAtPageTop(): boolean {
  const [atTop, setAtTop] = useState(() => typeof window === 'undefined' || window.scrollY <= 0);
  useEffect(() => {
    const onScroll = () => setAtTop(window.scrollY <= 0);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return atTop;
}
