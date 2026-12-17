import { useSyncExternalStore } from 'react';
import { getSeoConfig } from './seo';
import { getMotion } from './motion';

/**
 * Yandex Metrica. The counter number comes from the SEO config (the build's METRIKA_COUNTER);
 * without one nothing loads and no consent banner shows. Metrica sets cookies, so the tag loads only after
 * the visitor accepts (CookieBanner); the choice is kept in localStorage.
 *
 * The app is a single page, so the tag is initialized with defer and page views are sent by hand
 * (hit) on tab changes. Webvisor (session recording) stays off. Goals (goal) carry no usernames
 * or moves. Visit parameters (motionParams) say whether the device asks for reduced motion and what
 * the visitor chose about it, so we know how many never see the move animations.
 */

export type Consent = 'granted' | 'denied' | null;

type Ym = ((...args: unknown[]) => void) & { a?: unknown[][]; l?: number };
declare global {
  interface Window {
    ym?: Ym;
  }
}

const CONSENT_KEY = 'analyticsConsent';

/** Goal names; create them in the counter (the admin panel can) as JavaScript-event goals */
export type Goal =
  | 'import'
  | 'review_start'
  | 'review_done'
  | 'play_start'
  | 'play_end'
  | 'profile_collect'
  | 'language'
  | 'motion_choice'
  | 'fx_choice';

let consent: Consent = readConsent();
const listeners = new Set<() => void>();
let loaded = false;
/** Last URL sent, as the referrer of the next page view */
let lastUrl = document.referrer;

function readConsent(): Consent {
  try {
    const saved = localStorage.getItem(CONSENT_KEY);
    return saved === 'granted' || saved === 'denied' ? saved : null;
  } catch {
    return null;
  }
}

/** The counter number, or null when none is configured */
export function counterId(): number | null {
  const id = getSeoConfig()?.metrika?.trim();
  return id && /^\d+$/.test(id) ? Number(id) : null;
}

function load() {
  const id = counterId();
  if (loaded || id === null || consent !== 'granted') return;
  loaded = true;
  // Metrica's official loader: queue calls until tag.js arrives
  const ym: Ym =
    window.ym ??
    (function (...args: unknown[]) {
      (ym.a = ym.a ?? []).push(args);
    } as Ym);
  ym.l = Date.now();
  window.ym = ym;
  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://mc.yandex.ru/metrika/tag.js';
  document.head.appendChild(script);
  ym(id, 'init', { defer: true, clickmap: true, trackLinks: true, accurateTrackBounce: true, webvisor: false });
  sendMotionParams();
  hit();
}

/** Send a page view for the current URL (after a tab change; the title is already updated) */
export function hit() {
  const id = counterId();
  if (!loaded || id === null || !window.ym) return;
  const url = location.href;
  window.ym(id, 'hit', url, { title: document.title, referer: lastUrl });
  lastUrl = url;
}

/**
 * Visit parameters about reduced motion: `reducedMotion` yes/no (the system setting) and
 * `motionChoice` (animate / reduce / none = not asked yet, or never asked because the setting is off)
 */
export function sendMotionParams() {
  const id = counterId();
  if (!loaded || id === null || !window.ym) return;
  const { system, choice } = getMotion();
  window.ym(id, 'params', { reducedMotion: system ? 'yes' : 'no', motionChoice: choice ?? 'none' });
}

/** Record a goal (no-op without consent or a counter) */
export function goal(name: Goal, params?: Record<string, string | number>) {
  const id = counterId();
  if (!loaded || id === null || !window.ym) return;
  window.ym(id, 'reachGoal', name, params);
}

export function setConsent(next: Exclude<Consent, null>) {
  consent = next;
  try {
    localStorage.setItem(CONSENT_KEY, next);
  } catch {
    // Not persisted: the banner shows again next visit
  }
  listeners.forEach((listener) => listener());
  // Accepting loads the tag; declining after accepting takes effect on the next page load
  load();
}

/** Start Metrica if the visitor already accepted (called once at startup) */
export function initAnalytics() {
  load();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The visitor's choice; null while they haven't made one */
export function useConsent(): Consent {
  return useSyncExternalStore(subscribe, () => consent);
}
