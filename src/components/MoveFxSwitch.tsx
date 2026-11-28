import { setFxLevel, useFxSettings } from '../fx/prefs';
import { t, useLanguage } from '../i18n';

/**
 * Move animations on or off, as a switch under the flip button (the full settings, MoveFxPanel,
 * aren't shown for now). On = every effect (level "all"), off = static marking only (level "off").
 */
export function MoveFxSwitch() {
  useLanguage();
  const { level } = useFxSettings();
  const isOn = level !== 'off';
  return (
    <button
      role="switch"
      aria-checked={isOn}
      onClick={() => setFxLevel(isOn ? 'off' : 'all')}
      className="w-full flex items-center justify-between gap-2 px-3 py-0.5 text-xs text-gray-400 hover:text-white group"
    >
      <span>{t('fx.title')}</span>
      <span className={`relative shrink-0 w-7 h-3.5 rounded-full transition-colors ${isOn ? 'bg-steel-blue' : 'bg-gray-600 group-hover:bg-gray-500'}`}>
        <span className={`absolute top-0.5 left-0.5 w-2.5 h-2.5 rounded-full bg-white transition-transform ${isOn ? 'translate-x-3.5' : ''}`} />
      </span>
    </button>
  );
}
