import { lazy, Suspense } from 'react';
import { NavLink, Route, Routes, useLocation } from 'react-router-dom';
import App from './App';
import { LanguageSwitcher } from './components/LanguageSwitcher';
import { t, useLanguage } from './i18n';
import { withLang } from './routing';

// The profile (with its charts library) is a separate chunk, loaded when first opened
const ProfileScreen = lazy(() => import('./profile/ProfileScreen').then((m) => ({ default: m.ProfileScreen })));

/**
 * Page frame: header with the screen tabs, title and language switcher, then the current screen.
 * The analysis screen stays mounted on other routes (hidden), so its game, review and engine
 * survive a visit to the profile.
 */
export function Root() {
  useLanguage();
  const location = useLocation();
  const isProfile = location.pathname.startsWith('/profile');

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
      {/* Title centered; tabs on the left and language switcher on the right (stacked on phones) */}
      <header className="w-full flex flex-col-reverse items-center gap-2 sm:grid sm:grid-cols-[1fr_auto_1fr]">
        <nav className="flex gap-0.5 p-0.5 bg-gray-800 rounded-lg sm:justify-self-start" aria-label={t('nav.screens')}>
          <NavLink to={withLang('/')} end className={tab}>
            {t('nav.analysis')}
          </NavLink>
          <NavLink to={withLang('/profile')} className={tab}>
            {t('nav.profile')}
          </NavLink>
        </nav>
        <h1 className="text-xl sm:text-3xl font-bold text-white tracking-wide text-center">♟ {t('app.title')}</h1>
        <LanguageSwitcher className="self-end sm:justify-self-end" />
      </header>

      <App hidden={isProfile} />
      <Suspense fallback={<p className="text-gray-400 text-sm">{t('import.loading')}</p>}>
        <Routes>
          <Route path="/profile" element={<ProfileScreen />} />
          <Route path="/profile/:platform/:username" element={<ProfileScreen />} />
          <Route path="*" element={null} />
        </Routes>
      </Suspense>
    </div>
  );
}
