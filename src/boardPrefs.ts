import { useSyncExternalStore } from 'react';

/**
 * Auto-flip (turn the analysis board so the side to move is at the bottom), per browser
 * (localStorage `autoFlip`), shared live by the analysis screen and the settings menu.
 */
const KEY = 'autoFlip';

function read(): boolean {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'false') === true;
  } catch {
    return false;
  }
}

let autoFlip = read();
const listeners = new Set<() => void>();

export function setAutoFlip(on: boolean) {
  autoFlip = on;
  try {
    localStorage.setItem(KEY, JSON.stringify(on));
  } catch {
    // Not persisted, but still applied for this session
  }
  listeners.forEach((listener) => listener());
}

export function useAutoFlip(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => autoFlip
  );
}
