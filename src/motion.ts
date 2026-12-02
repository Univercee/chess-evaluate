import { useSyncExternalStore } from 'react';

/**
 * Reduced motion: the system's "reduce motion" setting (Android "Remove animations", iOS "Reduce
 * Motion", also some power-saving modes) and the visitor's answer to it, per browser (localStorage).
 * The site still respects the setting by default; the visitor may choose to see the animations
 * anyway (MotionDialog asks once, the settings menu changes it).
 *
 * With "animate" chosen, `<html data-motion="force">` lifts the CSS rules for reduced motion
 * (index.css), and every check of reduced motion in code goes through isReducedMotion().
 */

/** 'animate' = show animations despite the setting, 'reduce' = respect it, null = not asked yet */
export type MotionChoice = 'animate' | 'reduce' | null;

export interface MotionState {
  /** The system asks for reduced motion */
  system: boolean;
  choice: MotionChoice;
  /** Effective: animations are reduced */
  reduced: boolean;
}

const CHOICE_KEY = 'motionChoice';
const query = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : undefined;

function readChoice(): MotionChoice {
  try {
    const saved = JSON.parse(localStorage.getItem(CHOICE_KEY) ?? 'null');
    return saved === 'animate' || saved === 'reduce' ? saved : null;
  } catch {
    return null;
  }
}

/** Pure: whether animations are reduced, given the system setting and the visitor's choice */
export function motionReduced(system: boolean, choice: MotionChoice): boolean {
  return system && choice !== 'animate';
}

function make(system: boolean, choice: MotionChoice): MotionState {
  return { system, choice, reduced: motionReduced(system, choice) };
}

let state = make(query?.matches ?? false, readChoice());
const listeners = new Set<() => void>();

function publish(next: MotionState) {
  state = next;
  if (typeof document !== 'undefined') {
    if (state.system && !state.reduced) document.documentElement.dataset.motion = 'force';
    else delete document.documentElement.dataset.motion;
  }
  listeners.forEach((listener) => listener());
}

publish(state);
query?.addEventListener('change', () => publish(make(query.matches, state.choice)));

export function setMotionChoice(choice: Exclude<MotionChoice, null>) {
  try {
    localStorage.setItem(CHOICE_KEY, JSON.stringify(choice));
  } catch {
    // Not persisted, but still applied for this session
  }
  publish(make(state.system, choice));
}

export function getMotion(): MotionState {
  return state;
}

/** Effective reduced motion, for code outside React (e.g. an effect deciding whether to animate) */
export function isReducedMotion(): boolean {
  return state.reduced;
}

export function useMotion(): MotionState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state
  );
}
