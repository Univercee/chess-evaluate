import { t, useLanguage } from '../i18n';
import { preview } from '../sound/engine';
import { setSound, useSoundSettings } from '../sound/prefs';
import { SmallSwitch } from './SmallSwitch';

/** Sounds on or off (moves, the end of the game, animations), on the analysis and Play screens */
export function SoundSwitch() {
  useLanguage();
  const { soundOn } = useSoundSettings();
  return (
    <SmallSwitch
      label={t('sound.title')}
      isOn={soundOn}
      onChange={(on) => {
        setSound('soundOn', on);
        if (on) preview();
      }}
    />
  );
}
