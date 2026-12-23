import { MoveClass } from '../review/classify';
import { t, TranslationKey } from '../i18n';
import { MoveIcon } from './MoveIcon';

/**
 * Color and name per class; the icons' discs (MoveIcon) use the same hues. They tint
 * the board squares, the "better move" arrow, the review counts and the evaluation graph dots.
 */
export const MOVE_CLASS_META: Record<MoveClass, { color: string; label: TranslationKey }> = {
  brilliant: { color: '#1baca6', label: 'review.brilliant' },
  only: { color: '#4fa6ee', label: 'review.only' },
  best: { color: '#4fb35a', label: 'review.best' },
  excellent: { color: '#6aa860', label: 'review.excellent' },
  good: { color: '#a1c270', label: 'review.good' },
  inaccuracy: { color: '#c99a45', label: 'review.inaccuracy' },
  mistake: { color: '#e8833a', label: 'review.mistake' },
  miss: { color: '#e0523f', label: 'review.miss' },
  blunder: { color: '#c42a2e', label: 'review.blunder' },
  book: { color: '#b58a6c', label: 'review.book' },
  forced: { color: '#9ca3af', label: 'review.forced' },
};

/**
 * Color for text in a class's color, as a CSS value (`var(--mc-text-<class>)`, index.css): the class
 * colors on the dark theme (blunder's text a lighter red, its own reads 3.1:1), darker ones on the light.
 * For style properties only, not SVG attributes; shapes take MOVE_CLASS_META's color.
 */
export function moveClassTextColor(moveClass: MoveClass): string {
  return `var(--mc-text-${moveClass})`;
}

/** Classes for which the review points out the engine's best move instead */
export const ERROR_CLASSES: MoveClass[] = ['inaccuracy', 'mistake', 'miss', 'blunder'];

/** Display order, best to worst */
export const MOVE_CLASS_ORDER: MoveClass[] = [
  'brilliant',
  'only',
  'best',
  'excellent',
  'good',
  'book',
  'forced',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

/**
 * Share of the icon taken by its disc (r 50 in a 155 view box): the rest is glow. The icon is drawn
 * larger than the badge by this factor, so the disc has the badge's size and the glow spills around it.
 */
const DISC_SHARE = 0.645;

interface MoveClassBadgeProps {
  moveClass: MoveClass;
  /** Diameter of the disc in px */
  size?: number;
  /** Play the icon's animation (brilliant, only, mistake, miss, blunder have one; see MoveIcon) */
  animated?: boolean;
  className?: string;
}

/**
 * Round icon for a move classification, with its name as tooltip. The box keeps the disc's size,
 * so layouts don't change; the glow overflows it and doesn't catch clicks.
 */
export function MoveClassBadge({ moveClass, size = 16, animated = false, className = '' }: MoveClassBadgeProps) {
  const label = t(MOVE_CLASS_META[moveClass].label);
  const imageSize = Math.round(size / DISC_SHARE);
  const inset = (size - imageSize) / 2;
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`relative inline-block shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
    >
      <span className="absolute pointer-events-none" style={{ left: inset, top: inset }}>
        <MoveIcon moveClass={moveClass} size={imageSize} animated={animated} />
      </span>
    </span>
  );
}
