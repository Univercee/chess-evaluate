import { BADGE_INTRO_MS, BOARD_ANIMATION_MS } from '../components/boardConfig';
import { QUAKE_MS, SLICE_MS, SLICE_STRIKE_AT } from '../components/QuakeBoard';
import type { FxEffect, FxPack } from './types';

/**
 * The effects' descriptions (what they are, their weight, what they replace, how long they run)
 * and the packs: plain data, without the drawing (registry.tsx adds the layers). Kept apart so the
 * rules can be tested without a browser.
 */
export const EFFECT_META: Record<string, FxEffect> = {
  tint: { id: 'tint', label: 'fx.tint', description: 'fx.tintText', weight: 'base' },
  badge: { id: 'badge', label: 'fx.badge', description: 'fx.badgeText', weight: 'base' },
  'badge-intro': {
    id: 'badge-intro',
    label: 'fx.badgeIntro',
    description: 'fx.badgeIntroText',
    weight: 'major',
    icon: true,
    // It ends as the corner badge
    replaces: ['badge'],
    durationMs: BOARD_ANIMATION_MS + BADGE_INTRO_MS,
  },
  quake: { id: 'quake', label: 'fx.quake', description: 'fx.quakeText', weight: 'major', durationMs: QUAKE_MS, sounds: [{ cue: 'quake', atMs: BOARD_ANIMATION_MS }] },
  iaido: { id: 'iaido', label: 'fx.iaido', description: 'fx.iaidoText', weight: 'major', durationMs: SLICE_MS, sounds: [{ cue: 'slash', atMs: SLICE_STRIKE_AT }] },
  barrier: {
    id: 'barrier',
    label: 'fx.barrier',
    description: 'fx.barrierText',
    weight: 'major',
    durationMs: BOARD_ANIMATION_MS + BADGE_INTRO_MS,
    sounds: [{ cue: 'barrier', atMs: 0 }],
  },
};

export const PACKS: Record<string, FxPack> = {
  classic: {
    id: 'classic',
    label: 'fx.packClassic',
    description: 'fx.packClassicText',
    rules: [
      { when: {}, effects: ['tint', 'badge'] },
      { when: { classes: ['brilliant'] }, effects: ['badge-intro', 'quake'] },
      { when: { classes: ['only'] }, effects: ['badge-intro', 'iaido'] },
      { when: { classes: ['blunder'] }, effects: ['badge-intro', 'barrier'] },
    ],
  },
  minimal: {
    id: 'minimal',
    label: 'fx.packMinimal',
    description: 'fx.packMinimalText',
    rules: [{ when: {}, effects: ['tint', 'badge'] }],
  },
};
