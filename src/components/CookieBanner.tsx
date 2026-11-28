import { useEffect, useRef, useState } from 'react';
import { counterId, setConsent, useConsent } from '../analytics';
import { t } from '../i18n';

/**
 * Analytics consent: a banner at the bottom until the visitor chooses, and a "Privacy" link (in
 * the page footer) that explains what is collected and lets them change their choice. Nothing
 * shows when no Metrica counter is configured.
 */
export function CookieBanner() {
  const consent = useConsent();
  const [isPrivacyOpen, setIsPrivacyOpen] = useState(false);
  if (counterId() === null) return null;

  return (
    <>
      <footer className="w-full flex justify-center pt-2">
        <button
          onClick={() => setIsPrivacyOpen(true)}
          className="text-xs text-gray-500 hover:text-gray-300 underline underline-offset-2 transition-colors"
        >
          {t('privacy.link')}
        </button>
      </footer>

      {consent === null && !isPrivacyOpen && (
        <div
          role="region"
          aria-label={t('privacy.title')}
          className="fixed inset-x-0 bottom-0 z-40 p-3 flex justify-center pointer-events-none"
        >
          <div className="pointer-events-auto max-w-2xl w-full flex flex-wrap items-center gap-3 bg-gray-800 border border-gray-700 rounded-lg shadow-2xl px-4 py-3 text-sm text-gray-200">
            <p className="flex-1 min-w-60">
              {t('consent.text')}{' '}
              <button onClick={() => setIsPrivacyOpen(true)} className="underline underline-offset-2 text-gray-300 hover:text-white">
                {t('privacy.link')}
              </button>
            </p>
            <div className="flex gap-2 shrink-0">
              <button
                onClick={() => setConsent('denied')}
                className="px-3 py-1.5 rounded-md bg-gray-700 hover:bg-gray-600 text-white transition-colors"
              >
                {t('consent.decline')}
              </button>
              <button
                onClick={() => setConsent('granted')}
                className="px-3 py-1.5 rounded-md bg-green-700 hover:bg-green-600 text-white font-medium transition-colors"
              >
                {t('consent.accept')}
              </button>
            </div>
          </div>
        </div>
      )}

      {isPrivacyOpen && <PrivacyDialog onClose={() => setIsPrivacyOpen(false)} />}
    </>
  );
}

function PrivacyDialog({ onClose }: { onClose: () => void }) {
  const consent = useConsent();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const choose = (next: 'granted' | 'denied') => {
    setConsent(next);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="privacy-title"
        onClick={(e) => e.stopPropagation()}
        className="max-w-lg w-full bg-gray-800 border border-gray-700 rounded-lg shadow-2xl p-5 text-sm text-gray-200 flex flex-col gap-3"
      >
        <h2 id="privacy-title" className="text-base font-semibold text-white">
          {t('privacy.title')}
        </h2>
        <p>{t('privacy.body')}</p>
        <p className="text-gray-400">
          {consent === 'granted' ? t('privacy.statusGranted') : consent === 'denied' ? t('privacy.statusDenied') : t('privacy.statusNone')}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button ref={closeRef} onClick={onClose} className="px-3 py-1.5 rounded-md text-gray-300 hover:text-white">
            {t('privacy.close')}
          </button>
          <button onClick={() => choose('denied')} className="px-3 py-1.5 rounded-md bg-gray-700 hover:bg-gray-600 text-white">
            {t('consent.decline')}
          </button>
          <button onClick={() => choose('granted')} className="px-3 py-1.5 rounded-md bg-green-700 hover:bg-green-600 text-white font-medium">
            {t('consent.accept')}
          </button>
        </div>
      </div>
    </div>
  );
}
