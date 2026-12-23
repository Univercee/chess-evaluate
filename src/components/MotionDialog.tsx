import { useEffect, useRef } from 'react';
import { goal, sendMotionParams } from '../analytics';
import { t, useLanguage } from '../i18n';
import { MotionChoice, setMotionChoice, useMotion } from '../motion';

/**
 * Asked once, when the device asks for reduced motion and the visitor hasn't chosen yet: show the
 * move animations anyway, or keep them off. Closing it (Escape, outside click) keeps them off. The
 * choice can be changed later in the settings menu.
 */
export function MotionDialog() {
  useLanguage();
  const { system, choice } = useMotion();
  const isOpen = system && choice === null;
  const animateRef = useRef<HTMLButtonElement>(null);

  const choose = (next: Exclude<MotionChoice, null>) => {
    setMotionChoice(next);
    goal('motion_choice', { choice: next, from: 'dialog' });
    sendMotionParams();
  };

  useEffect(() => {
    if (!isOpen) return;
    animateRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && choose('reduce');
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen]);

  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60" onClick={() => choose('reduce')}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="motion-title"
        onClick={(e) => e.stopPropagation()}
        className="max-w-md w-full bg-gray-800 border border-gray-700 rounded-lg shadow-2xl p-5 text-sm text-gray-200 flex flex-col gap-3"
      >
        <h2 id="motion-title" className="text-base font-semibold text-white">
          {t('motion.dialogTitle')}
        </h2>
        <p>{t('motion.dialogText')}</p>
        <p className="text-gray-400">{t('motion.dialogHint')}</p>
        <div className="flex flex-wrap justify-end gap-2">
          <button onClick={() => choose('reduce')} className="px-3 py-1.5 rounded-md bg-gray-700 hover:bg-gray-600 text-white">
            {t('motion.reduce')}
          </button>
          <button
            ref={animateRef}
            onClick={() => choose('animate')}
            className="px-3 py-1.5 rounded-md bg-steel-blue hover:bg-steel-blue-dark text-on-accent font-medium"
          >
            {t('motion.animate')}
          </button>
        </div>
      </div>
    </div>
  );
}
