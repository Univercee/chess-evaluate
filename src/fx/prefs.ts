import { useSyncExternalStore } from 'react';
import type { FxLevel } from './types';

/**
 * Move-effect settings, per browser (localStorage), shared live by every board that shows effects
 * (the analysis screen and the home page): a module-level store, as usePersistentState is per component.
 */
export interface FxSettings {
  level: FxLevel;
  pack: string;
  disabled: string[];
}

export const DEFAULT_PACK = 'classic';
const KEYS = { level: 'fxLevel', pack: 'fxPack', disabled: 'fxDisabled' } as const;

function read<T>(key: string, fallback: T, valid: (value: unknown) => boolean): T {
  try {
    const raw = localStorage.getItem(key);
    const value = raw === null ? fallback : JSON.parse(raw);
    return valid(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

let settings: FxSettings = {
  level: read<FxLevel>(KEYS.level, 'all', (v) => v === 'all' || v === 'major' || v === 'off'),
  pack: read(KEYS.pack, DEFAULT_PACK, (v) => typeof v === 'string'),
  disabled: read<string[]>(KEYS.disabled, [], (v) => Array.isArray(v) && v.every((id) => typeof id === 'string')),
};
const listeners = new Set<() => void>();

function update(next: Partial<FxSettings>) {
  settings = { ...settings, ...next };
  for (const [name, key] of Object.entries(KEYS) as [keyof FxSettings, string][]) {
    try {
      localStorage.setItem(key, JSON.stringify(settings[name]));
    } catch {
      // Not persisted, but still applied for this session
    }
  }
  listeners.forEach((listener) => listener());
}

export const setFxLevel = (level: FxLevel) => update({ level });
export const setFxPack = (pack: string) => update({ pack });
export const toggleFxEffect = (id: string) =>
  update({ disabled: settings.disabled.includes(id) ? settings.disabled.filter((d) => d !== id) : [...settings.disabled, id] });

export function useFxSettings(): FxSettings {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => settings
  );
}

const reducedMotionQuery = () => (typeof window !== 'undefined' ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : undefined);

/** The system's "reduce motion" setting, live */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    (listener) => {
      const query = reducedMotionQuery();
      query?.addEventListener('change', listener);
      return () => query?.removeEventListener('change', listener);
    },
    () => reducedMotionQuery()?.matches ?? false
  );
}
