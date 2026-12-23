import { useSyncExternalStore } from 'react';

/**
 * Color theme: dark (the brand's ink field) or light, per browser (localStorage `theme`). By default it
 * follows the device (prefers-color-scheme); the settings menu chooses one by hand. The light theme is
 * `<html data-theme="light">`, which overrides the color variables (index.css); the dark one is the
 * default CSS. An inline script in index.html's head sets the attribute before the page paints, from the
 * same key, so a light page doesn't flash dark: keep the two in step.
 */

export type ThemeChoice = 'system' | 'dark' | 'light';
export type Theme = 'dark' | 'light';

export interface ThemeState {
  choice: ThemeChoice;
  /** The device asks for a light color scheme */
  systemLight: boolean;
  /** Effective theme */
  theme: Theme;
}

const CHOICE_KEY = 'theme';
/** The browser's toolbar color (meta theme-color) per theme: the page background */
const THEME_COLOR: Record<Theme, string> = { dark: '#0B0F17', light: '#EBE6DB' };
const query = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-color-scheme: light)') : undefined;

/** Pure: a saved value as a choice ('system' for anything unknown) */
export function parseThemeChoice(saved: string | null): ThemeChoice {
  try {
    const value = JSON.parse(saved ?? 'null');
    return value === 'dark' || value === 'light' ? value : 'system';
  } catch {
    return 'system';
  }
}

/** Pure: the effective theme, given the choice and whether the device asks for light */
export function resolveTheme(choice: ThemeChoice, systemLight: boolean): Theme {
  return choice === 'system' ? (systemLight ? 'light' : 'dark') : choice;
}

function readChoice(): ThemeChoice {
  try {
    return parseThemeChoice(localStorage.getItem(CHOICE_KEY));
  } catch {
    return 'system';
  }
}

function make(choice: ThemeChoice, systemLight: boolean): ThemeState {
  return { choice, systemLight, theme: resolveTheme(choice, systemLight) };
}

let state = make(readChoice(), query?.matches ?? false);
const listeners = new Set<() => void>();

function publish(next: ThemeState) {
  state = next;
  if (typeof document !== 'undefined') {
    if (state.theme === 'light') document.documentElement.dataset.theme = 'light';
    else delete document.documentElement.dataset.theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[state.theme]);
  }
  listeners.forEach((listener) => listener());
}

publish(state);
query?.addEventListener('change', () => publish(make(state.choice, query.matches)));

export function setThemeChoice(choice: ThemeChoice) {
  try {
    if (choice === 'system') localStorage.removeItem(CHOICE_KEY);
    else localStorage.setItem(CHOICE_KEY, JSON.stringify(choice));
  } catch {
    // Not persisted, but still applied for this session
  }
  publish(make(choice, state.systemLight));
}

export function getTheme(): ThemeState {
  return state;
}

export function useTheme(): ThemeState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state
  );
}
