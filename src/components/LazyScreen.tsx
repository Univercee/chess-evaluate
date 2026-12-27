import { Component, ReactNode, Suspense } from 'react';
import { t, useLanguage } from '../i18n';

/**
 * A part of the page whose chunk didn't load: the connection dropped, or a deploy removed the files of the
 * build this tab runs. Reloading is left to the visitor, as it drops what other tabs hold (a game being played).
 */
export function LoadFailed() {
  useLanguage();
  return (
    <div role="alert" className="flex flex-col items-center gap-3 p-4 text-center text-sm text-gray-300">
      <p>{t('load.failed')}</p>
      <button
        onClick={() => window.location.reload()}
        className="px-4 py-2 rounded-lg bg-steel-blue hover:bg-steel-blue-dark text-white font-medium transition-colors"
      >
        {t('load.reload')}
      </button>
    </div>
  );
}

/**
 * A screen in a chunk of its own (React.lazy): "Loading" until it comes, LoadFailed if it doesn't, both only
 * while the screen is the one shown. Without the boundary React would drop the whole page, header included.
 */
export class LazyScreen extends Component<{ shown: boolean; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    const { shown, children } = this.props;
    if (this.state.failed) return shown && <LoadFailed />;
    return <Suspense fallback={shown && <p className="text-gray-400 text-sm">{t('import.loading')}</p>}>{children}</Suspense>;
  }
}
