import { setFxLevel, useFxSettings } from '../fx/prefs';
import { t, useLanguage } from '../i18n';
import { SmallSwitch } from './SmallSwitch';

/**
 * Move animations on or off, as a switch under the flip button (the full settings, MoveFxPanel,
 * aren't shown for now). On = every effect (level "all"), off = static marking only (level "off").
 */
export function MoveFxSwitch() {
  useLanguage();
  const { level } = useFxSettings();
  const isOn = level !== 'off';
  return <SmallSwitch label={t('fx.title')} isOn={isOn} onChange={(on) => setFxLevel(on ? 'all' : 'off')} />;
}
