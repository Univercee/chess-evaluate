import { Platform } from './types';

/** localStorage key of the remembered username: "chesscomUsername" / "lichessUsername" */
const usernameKey = (platform: Platform) => `${platform}Username`;

export function readSavedUsername(platform: Platform): string | null {
  try {
    return localStorage.getItem(usernameKey(platform)) || null;
  } catch {
    // Storage unavailable (private mode, blocked site data): just don't remember
    return null;
  }
}

export function writeSavedUsername(platform: Platform, name: string | null) {
  try {
    if (name) localStorage.setItem(usernameKey(platform), name);
    else localStorage.removeItem(usernameKey(platform));
  } catch {
    // Not persisted, but still used for this session
  }
}
