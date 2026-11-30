import { useSyncExternalStore } from 'react';

/**
 * Sound on or off, per browser (localStorage), shared live by every screen. The home page has its own
 * switch, off by default: its game plays by itself, and a page shouldn't make noise unasked.
 */
export interface SoundSettings {
  soundOn: boolean;
  soundHome: boolean;
}

function read(key: keyof SoundSettings, fallback: boolean): boolean {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null');
    return typeof value === 'boolean' ? value : fallback;
  } catch {
    return fallback;
  }
}

let settings: SoundSettings = { soundOn: read('soundOn', true), soundHome: read('soundHome', false) };
const listeners = new Set<() => void>();

export function setSound(key: keyof SoundSettings, on: boolean) {
  settings = { ...settings, [key]: on };
  try {
    localStorage.setItem(key, JSON.stringify(on));
  } catch {
    // Not persisted, but still applied for this session
  }
  listeners.forEach((listener) => listener());
}

export function useSoundSettings(): SoundSettings {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => settings
  );
}
