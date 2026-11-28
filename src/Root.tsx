import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import App from './App';
import { PlayScreen } from './play/PlayScreen';
import { LanguageSwitcher } from './components/LanguageSwitcher';
import { CookieBanner } from './components/CookieBanner';
import { hit } from './analytics';
import { setSeoPage, t, useLanguage } from './i18n';
import { withLang } from './routing';

// The profile (with its charts library) is a separate chunk, loaded when first opened
const ProfileScreen = lazy(() => import('./profile/ProfileScreen').then((m) => ({ default: m.ProfileScreen })));

/**
 * Page frame: header with the screen tabs and language switcher, then the current screen.
 * All three screens stay mounted on other routes (hidden), so the imported game and its review, the
 * game being played, or the collected profile survive switching tabs. Play and profile mount on
 * their first visit: the bot worker doesn't start for people who never play, and the profile chunk
 * (charts) isn't loaded until needed.
 */
export function Root() {
  useLanguage();
  const location = useLocation();
  const isProfile = location.pathname === '/profile';
  const isPlay = location.pathname === '/play';
  const [playVisited, setPlayVisited] = useState(isPlay);
  const [profileVisited, setProfileVisited] = useState(isProfile);
  // The first page view is sent when Metrica starts (initAnalytics); later ones on tab changes
  const isFirstPage = useRef(true);
  useEffect(() => {
    if (isPlay) setPlayVisited(true);
    if (isProfile) setProfileVisited(true);
    // Document title, description and canonical follow the tab, then the page view is sent
    setSeoPage(isPlay ? 'play' : isProfile ? 'profile' : 'home');
    if (isFirstPage.current) isFirstPage.current = false;
    else hit();
  }, [isPlay, isProfile]);

  const tab = ({ isActive }: { isActive: boolean }) =>
    `px-3 py-1 rounded-md text-sm font-medium transition-colors ${
      isActive ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white'
    }`;

  return (
    // The analysis screen is centered vertically; the profile starts at the top (its height varies)
    <div
      className={`min-h-screen bg-gradient-to-br from-gray-800 to-gray-900 flex flex-col items-center p-4 gap-4 ${
        isProfile ? 'justify-start' : 'justify-center'
      }`}
    >
      {/* Tabs on the left, language on the right; the page title is for screen readers and search only */}
      <header className="w-full flex items-center justify-between gap-2">
        <h1 className="sr-only">{t('app.title')}</h1>
        <nav className="flex gap-0.5 p-0.5 bg-gray-800 rounded-lg" aria-label={t('nav.screens')}>
          <NavLink to={withLang('/')} end className={tab}>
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

      <App hidden={isProfile || isPlay} />
      {playVisited && <PlayScreen hidden={!isPlay} />}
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
      <CookieBanner />
    </div>
  );
}
