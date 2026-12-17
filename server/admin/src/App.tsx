import { useEffect, useState } from 'react';
import { api, Me, setUnauthorizedHandler } from './api';
import { Login } from './Login';
import { PlanPage } from './PlanPage';
import { SeoPage } from './SeoPage';
import { SocialPage } from './SocialPage';
import { StatsPage } from './StatsPage';

type Tab = 'seo' | 'stats' | 'social' | 'plan';
const TABS: Tab[] = ['seo', 'stats', 'social', 'plan'];

/** Admin panel: login, then SEO settings, statistics, social networks and the content plan */
export function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  // The tab is kept in the URL hash (#stats, #social, #plan), so a reload stays on it
  const [tab, setTabState] = useState<Tab>(() => TABS.find((t) => t !== 'seo' && location.hash === `#${t}`) ?? 'seo');
  const setTab = (next: Tab) => {
    setTabState(next);
    history.replaceState(null, '', next === 'seo' ? location.pathname : `#${next}`);
  };

  const loadMe = () =>
    api<Me>('/api/admin/me')
      .then(setMe)
      .catch(() => setMe(null));

  useEffect(() => {
    setUnauthorizedHandler(() => setMe(null));
    loadMe();
  }, []);

  if (me === undefined) return <p className="p-8 text-gray-400">Загрузка…</p>;
  if (me === null) return <Login onLogin={loadMe} />;

  const logout = async () => {
    await api('/api/admin/logout', { method: 'POST' }).catch(() => {});
    setMe(null);
  };

  const tabClass = (active: boolean) =>
    `px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${active ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white'}`;

  return (
    <div className="min-h-screen bg-gray-900 text-gray-100">
      <header className="border-b border-gray-800 bg-gray-900/95 sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center gap-4">
          <span className="font-semibold">Checkblade · админка</span>
          <nav className="flex gap-1 p-0.5 bg-gray-800 rounded-lg">
            <button className={tabClass(tab === 'seo')} onClick={() => setTab('seo')}>
              SEO
            </button>
            <button className={tabClass(tab === 'stats')} onClick={() => setTab('stats')}>
              Статистика
            </button>
            <button className={tabClass(tab === 'social')} onClick={() => setTab('social')}>
              Соцсети
            </button>
            <button className={tabClass(tab === 'plan')} onClick={() => setTab('plan')}>
              План
            </button>
          </nav>
          <span className="ml-auto text-sm text-gray-400">{me.user}</span>
          <button onClick={logout} className="text-sm text-gray-400 hover:text-white">
            Выйти
          </button>
        </div>
      </header>
      <main className="max-w-6xl mx-auto px-4 py-6">
        {tab === 'seo' ? <SeoPage me={me} /> : tab === 'stats' ? <StatsPage /> : tab === 'social' ? <SocialPage /> : <PlanPage />}
      </main>
    </div>
  );
}
