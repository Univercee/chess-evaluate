import { BADGE_INTRO_MS, BOARD_ANIMATION_MS } from '../components/boardConfig';
import { DASH_SOUND_EARLY_MS, impactLeadMs, impactMs, IMPACT_MAX_LEAD_MS, IMPACT_MS } from './impact';
import { QUAKE_MS, SLICE_MS, SLICE_STRIKE_AT } from '../components/QuakeBoard';
import type { PieceSymbol } from 'chess.js';
import { DEAD_MS, DEAD_SPOKEN, deadSounds } from './dead';
import type { FxEffect, FxPack } from './types';

const ALL_PIECES: PieceSymbol[] = ['p', 'n', 'b', 'r', 'q', 'k'];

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
  quake: { id: 'quake', label: 'fx.quake', description: 'fx.quakeText', weight: 'major', choice: { classes: ['brilliant'], pieces: ALL_PIECES }, durationMs: QUAKE_MS, sounds: [{ cue: 'quake', atMs: BOARD_ANIMATION_MS }] },
  iaido: { id: 'iaido', label: 'fx.iaido', description: 'fx.iaidoText', weight: 'major', choice: { classes: ['only'], pieces: ALL_PIECES }, durationMs: SLICE_MS, sounds: [{ cue: 'slash', atMs: SLICE_STRIKE_AT }] },
  barrier: {
    id: 'barrier',
    label: 'fx.barrier',
    description: 'fx.barrierText',
    weight: 'major',
    choice: { classes: ['blunder'], pieces: ALL_PIECES },
    durationMs: BOARD_ANIMATION_MS + BADGE_INTRO_MS,
    sounds: [{ cue: 'barrier', atMs: 0 }],
  },
  // Before the move: the knight's eye, its burst, the impact frame, the shockwave, the dash
  impact: {
    id: 'impact',
    label: 'fx.impact',
    description: 'fx.impactText',
    weight: 'major',
    choice: { classes: ['brilliant'], pieces: ['n'] },
    // A brilliant move's other big animation: not both
    replaces: ['quake'],
    // At the longest; per move, the knight dashes once the pieces the wave pushed are still
    leadMs: IMPACT_MAX_LEAD_MS,
    durationMs: IMPACT_MS,
    sounds: [
      { cue: 'impact', atMs: 0 },
      { cue: 'dash', atMs: IMPACT_MAX_LEAD_MS - DASH_SOUND_EARLY_MS },
    ],
    timing: ({ from, flipped }) => {
      const lead = impactLeadMs(from, flipped);
      return {
        leadMs: lead,
        durationMs: impactMs(from, flipped),
        sounds: [
          { cue: 'impact', atMs: 0 },
          { cue: 'dash', atMs: lead - DASH_SOUND_EARLY_MS },
        ],
      };
    },
  },
  // After the move: the board goes dark, then a blade cuts it (DEAD_SPOKEN: after お前はもう死んでいる)
  dead: {
    id: 'dead',
    label: 'fx.dead',
    description: DEAD_SPOKEN ? 'fx.deadSpokenText' : 'fx.deadText',
    weight: 'major',
    choice: { classes: ['brilliant'], pieces: ['r'] },
    // A brilliant move's other big animation: not both
    replaces: ['quake'],
    durationMs: DEAD_MS,
    credit: DEAD_SPOKEN ? 'VOICEVOX:青山龍星, VOICEVOX:雀松朱司' : undefined,
    sounds: deadSounds(DEAD_SPOKEN),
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
      { when: { classes: ['brilliant'], pieces: ['n'] }, effects: ['impact'] },
      { when: { classes: ['brilliant'], pieces: ['r'] }, effects: ['dead'] },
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
