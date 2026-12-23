import { ChevronDown } from 'lucide-react';
import { DEFAULT_PACK, setFxLevel, setFxPack, toggleFxEffect, useFxSettings } from '../fx/prefs';
import { EFFECTS, PACKS } from '../fx/registry';
import { packEffectIds } from '../fx/resolve';
import type { FxLevel } from '../fx/types';
import { usePersistentState } from '../hooks/usePersistentState';
import { t, TranslationKey, useLanguage } from '../i18n';

const LEVELS: { id: FxLevel; label: TranslationKey }[] = [
  { id: 'all', label: 'fx.levelAll' },
  { id: 'major', label: 'fx.levelMajor' },
  { id: 'off', label: 'fx.levelOff' },
];

/**
 * Sidebar panel: how moves are animated (src/fx/). The level (all / important only / off), the
 * pack, and each of the pack's effects on or off. Settings are per browser and apply to every board.
 */
export function MoveFxPanel() {
  useLanguage();
  const settings = useFxSettings();
  const [isCollapsed, setIsCollapsed] = usePersistentState('fxPanelCollapsed', true);
  const pack = PACKS[settings.pack] ?? PACKS[DEFAULT_PACK];

  return (
    <section className="bg-gray-800 rounded-lg p-3">
      <h2 className={`text-sm text-gray-400 ${isCollapsed ? '' : 'mb-3'}`}>
        <button
          onClick={() => setIsCollapsed(!isCollapsed)}
          aria-expanded={!isCollapsed}
          className="max-w-full inline-flex items-center gap-1 text-left hover:text-white transition-colors"
        >
          <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${isCollapsed ? '-rotate-90' : ''}`} />
          <span className="truncate">{t('fx.title')}</span>
        </button>
      </h2>

      {!isCollapsed && (
        <div className="flex flex-col gap-4 text-sm">
          <div role="radiogroup" aria-label={t('fx.level')} className="grid grid-cols-3 gap-1 p-1 bg-gray-900 rounded-md">
            {LEVELS.map(({ id, label }) => (
              <button
                key={id}
                role="radio"
                aria-checked={settings.level === id}
                onClick={() => setFxLevel(id)}
                className={`px-2 py-1 rounded text-xs font-medium transition-colors ${
                  settings.level === id ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white'
                }`}
              >
                {t(label)}
              </button>
            ))}
          </div>

          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 text-xs text-gray-500">{t('fx.pack')}</legend>
            {Object.values(PACKS).map((option) => (
              <label key={option.id} className="flex gap-2 p-2 rounded-md cursor-pointer hover:bg-gray-700/50">
                <input
                  type="radio"
                  name="fx-pack"
                  className="mt-0.5 accent-steel-blue"
                  checked={pack.id === option.id}
                  onChange={() => setFxPack(option.id)}
                />
                <span>
                  <span className="block text-gray-200">{t(option.label)}</span>
                  <span className="block text-xs text-gray-500">{t(option.description)}</span>
                </span>
              </label>
            ))}
          </fieldset>

          <div className="flex flex-col gap-0.5">
            <p className="mb-1 text-xs text-gray-500">{t('fx.effects')}</p>
            {packEffectIds(pack).map((id) => {
              const effect = EFFECTS[id];
              if (!effect) return null;
              const isOn = !settings.disabled.includes(id);
              return (
                <button
                  key={id}
                  role="switch"
                  aria-checked={isOn}
                  title={t(effect.description)}
                  onClick={() => toggleFxEffect(id)}
                  className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded text-left text-gray-300 hover:text-white group"
                >
                  <span>{t(effect.label)}</span>
                  <span
                    className={`relative shrink-0 w-7 h-3.5 rounded-full transition-colors ${
                      isOn ? 'bg-steel-blue' : 'bg-gray-600 group-hover:bg-gray-500/50'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 w-2.5 h-2.5 rounded-full bg-on-accent transition-transform ${isOn ? 'translate-x-3.5' : ''}`}
                    />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
