import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { Home } from 'lucide-react';
import App from './App';
import { LandingScreen } from './landing/LandingScreen';
import { LanguageSwitcher } from './components/LanguageSwitcher';
import { CookieBanner } from './components/CookieBanner';
import { SeoContent, SiteFooter } from './components/SeoContent';
import { counterId, hit } from './analytics';
import { getSeoTexts, SeoPage } from './seo';
import { getLanguage, setSeoPage, t, useLanguage } from './i18n';
import { withLang } from './routing';

// Play (the bot) and the profile (with its charts library) are separate chunks, loaded when first
// opened, so the analysis page doesn't download them
const PlayScreen = lazy(() => import('./play/PlayScreen').then((m) => ({ default: m.PlayScreen })));
const ProfileScreen = lazy(() => import('./profile/ProfileScreen').then((m) => ({ default: m.ProfileScreen })));

/**
 * Page frame: header with the home link, the screen tabs and the language switcher, then the
 * current page: the home page (/, also for unknown paths) or a screen (/analysis, /play, /profile).
 * The screens stay mounted on other routes (hidden), so the imported game and its review, the game
 * being played, or the collected profile survive switching tabs. Play and profile mount on their
 * first visit: the bot worker doesn't start for people who never play, and the profile chunk
 * (charts) isn't loaded until needed.
 */
export function Root() {
  useLanguage();
  const location = useLocation();
  const isAnalysis = location.pathname === '/analysis';
  const isProfile = location.pathname === '/profile';
  const isPlay = location.pathname === '/play';
  const isHome = !isAnalysis && !isProfile && !isPlay;
  const [playVisited, setPlayVisited] = useState(isPlay);
  const [profileVisited, setProfileVisited] = useState(isProfile);
  const [isPrivacyOpen, setIsPrivacyOpen] = useState(false);
  const page: SeoPage = isAnalysis ? 'analysis' : isPlay ? 'play' : isProfile ? 'profile' : 'home';
  // The first page view is sent when Metrica starts (initAnalytics); later ones on tab changes
  const isFirstPage = useRef(true);
  useEffect(() => {
    if (isPlay) setPlayVisited(true);
    if (isProfile) setProfileVisited(true);
    // Document title, description and canonical follow the tab, then the page view is sent
    setSeoPage(page);
    if (isFirstPage.current) isFirstPage.current = false;
    else hit();
  }, [isPlay, isProfile, page]);

  const tab = ({ isActive }: { isActive: boolean }) =>
    `px-3 py-1 rounded-md text-sm font-medium transition-colors ${
      isActive ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white'
    }`;

  return (
    // overflow-x-clip: effects reaching past the board (BlunderCube) never add a horizontal scrollbar
    <div className="min-h-screen overflow-x-clip bg-gradient-to-br from-gray-800 to-gray-900 flex flex-col items-center p-4 gap-4">
      {/* Home and the screen tabs on the left, language on the right */}
      <header className="w-full flex items-center justify-between gap-2">
        <nav className="flex gap-0.5 p-0.5 bg-gray-800 rounded-lg" aria-label={t('nav.screens')}>
          <NavLink to={withLang('/')} end className={(state) => `${tab(state)} flex items-center`} aria-label={t('nav.home')} title={t('nav.home')}>
            <Home className="w-4 h-4" aria-hidden />
          </NavLink>
          <NavLink to={withLang('/analysis')} className={tab}>
            {t('nav.analysis')}
          </NavLink>
          <NavLink to={withLang('/play')} className={tab}>
            {t('nav.play')}
          </NavLink>
          <NavLink to={withLang('/profile')} className={tab}>
            {t('nav.profile')}
          </NavLink>
        </nav>
        <LanguageSwitcher />
      </header>
      {/* The page's heading from the SEO config (edited in the admin panel), in the current language */}
      <h1 className="w-full text-center text-lg sm:text-xl font-semibold text-gray-100">
        {getSeoTexts(page, getLanguage())?.heading || t('app.title')}
      </h1>

      {/* The screens fill at least the rest of the first screen, so the text below starts under the
          fold and doesn't jump while a lazy screen loads (layout shift). The analysis and play screens
          are centered vertically; the home page and the profile start at the top */}
      <div
        className={`w-full flex flex-col items-center gap-4 min-h-[calc(100svh-6rem)] ${
          isProfile || isHome ? 'justify-start' : 'justify-center'
        }`}
      >
        <LandingScreen hidden={!isHome} />
        <App hidden={!isAnalysis} />
        {playVisited && (
          <Suspense fallback={isPlay && <p className="text-gray-400 text-sm">{t('import.loading')}</p>}>
            <PlayScreen hidden={!isPlay} />
          </Suspense>
        )}
        {profileVisited && (
          <Suspense fallback={isProfile && <p className="text-gray-400 text-sm">{t('import.loading')}</p>}>
            <ProfileScreen hidden={!isProfile} />
          </Suspense>
        )}
        {/* Former per-player profile addresses (/profile/chesscom/name) open the profile tab. The
            pattern needs a segment after /profile: "/profile/*" would also match /profile itself */}
        <Routes>
          <Route path="/profile/:rest/*" element={<Navigate to={withLang('/profile')} replace />} />
          <Route path="*" element={null} />
        </Routes>
      </div>
      <SeoContent page={page} />
      <SiteFooter onPrivacy={counterId() === null ? undefined : () => setIsPrivacyOpen(true)} />
      <CookieBanner isPrivacyOpen={isPrivacyOpen} setIsPrivacyOpen={setIsPrivacyOpen} />
    </div>
  );
}
