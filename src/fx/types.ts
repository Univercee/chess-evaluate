import type { CSSProperties, ReactNode } from 'react';
import type { Color, PieceSymbol } from 'chess.js';
import type { TileFxSpec } from '../components/QuakeBoard';
import type { TranslationKey } from '../i18n';
import type { MoveClass } from '../review/classify';
import type { Cue } from '../sound/cues';

/** What a move does besides moving (from chess.js flags and the SAN suffix) */
export type MoveAction = 'capture' | 'enPassant' | 'castle' | 'promotion' | 'check' | 'mate';

/** Everything an effect may need about the move being shown */
export interface MoveFxContext {
  from: string;
  to: string;
  piece: PieceSymbol;
  color: Color;
  actions: MoveAction[];
  /** The review's class, or null before (or without) a review */
  moveClass: MoveClass | null;
  boardWidth: number;
  /** Board seen from Black */
  flipped: boolean;
  /** Changes for every showing of a move: effects restart (game and move index) */
  runKey: string;
  /** "light" while the user jumps or flips through moves quickly (see navigation.ts) */
  intensity: 'full' | 'light';
}

/**
 * How an effect counts for the level setting and auto-reduction:
 * - base: static marking (square tint, corner badge), always shown unless turned off;
 * - minor: small animations, dropped at "important only" and when nothing should move;
 * - major: big animations (intro, quake, barrier), dropped also when flipping through moves.
 */
export type FxWeight = 'base' | 'minor' | 'major';

export interface FxRenderOptions {
  /** False when nothing should move (reduced motion): draw the static form. Not level "off": the icons stay animated */
  animate: boolean;
}

/**
 * One move effect. It can draw on any of the board's layers: square styles (react-chessboard
 * customSquareStyles), the tiles (QuakeSquare, through QuakeContext) and an overlay above the board.
 */
export interface FxEffect {
  id: string;
  label: TranslationKey;
  description: TranslationKey;
  weight: FxWeight;
  /** The move icon's own animation: plays at level "off" too (not with reduced motion) */
  icon?: boolean;
  /** Effects this one stands in for when both apply (the intro ends as the corner badge) */
  replaces?: string[];
  /** How long it runs from the move (ms); the home page's player waits for it */
  durationMs?: number;
  /** The animation's own sounds, started `atMs` after the move (src/sound/). A class's sound isn't here: see classCue */
  sounds?: { cue: Cue; atMs: number }[];
  squareStyles?: (ctx: MoveFxContext) => Record<string, CSSProperties>;
  /** A tile animation started at the move; the tiles stop it after durationMs */
  tiles?: (ctx: MoveFxContext) => TileFxSpec;
  overlay?: (ctx: MoveFxContext, options: FxRenderOptions) => ReactNode;
}

/**
 * When a pack applies effects: every given condition must hold, and within one a move matches any
 * listed value (classes: its class is one of them; actions: it has at least one of them)
 */
export interface FxRule {
  when: { classes?: MoveClass[]; pieces?: PieceSymbol[]; actions?: MoveAction[] };
  effects: string[];
}

/** A set of rules: which effects go with which moves */
export interface FxPack {
  id: string;
  label: TranslationKey;
  description: TranslationKey;
  rules: FxRule[];
}

/** all: every effect; major: static marking and the big moments; off: static marking only */
export type FxLevel = 'all' | 'major' | 'off';

export interface FxPrefs {
  level: FxLevel;
  pack: string;
  /** Effects the user turned off */
  disabled: string[];
  reducedMotion: boolean;
}
