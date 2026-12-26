import { CSSProperties } from 'react';
import { MoveClass } from '../review/evaluation';
import { MOVE_CLASS_META, MoveClassBadge } from './MoveClassBadge';

interface BadgeProps {
  /** Destination square of the move, e.g. "e4" */
  square: string;
  moveClass: MoveClass;
  boardWidth: number;
  /** Board seen from Black */
  flipped: boolean;
}

/** Where a square and its corner badge are on the board, as displayed */
export function badgeGeometry(square: string, boardWidth: number, flipped: boolean) {
  const cell = boardWidth / 8;
  const size = Math.max(18, Math.round(cell * 0.4));
  // Column/row of the square as displayed: a1 is bottom-left, or top-right when flipped
  const fileIndex = square.charCodeAt(0) - 97;
  const rankNumber = Number(square[1]);
  const file = flipped ? 7 - fileIndex : fileIndex;
  const rank = flipped ? 9 - rankNumber : rankNumber;
  return {
    cell,
    size,
    squareLeft: file * cell,
    squareTop: (8 - rank) * cell,
    // The badge sits on the square's top-right corner, kept inside the board
    left: Math.min((file + 1) * cell - size * 0.65, boardWidth - size),
    top: Math.max((8 - rank) * cell - size * 0.35, 0),
  };
}

/**
 * Move-class badge on the top-right corner of the move's destination square (move effect "badge").
 * `animated` plays the icon's own glow animation (MoveIcon). No CSS filter (drop-shadow) around a
 * badge: the icon animates inside, so the filter would be computed again on every frame.
 */
export function MoveBadge({ square, moveClass, boardWidth, flipped, animated = true }: BadgeProps & { animated?: boolean }) {
  const { size, left, top } = badgeGeometry(square, boardWidth, flipped);
  return (
    <div className="absolute z-10 pointer-events-none" style={{ left, top }}>
      <MoveClassBadge moveClass={moveClass} size={size} animated={animated} />
    </div>
  );
}

/**
 * The badge's intro (move effect "badge-intro"): the square flashes in the class color while a
 * large badge pops up in its middle, holds, then shrinks into the corner, where it stays. Drawn
 * large and scaled down (not up), so it stays sharp. Keyframes mb-* are in index.css, timings in
 * boardConfig.ts (BADGE_INTRO_MS). Remount it (change its key) to replay.
 */
export function MoveBadgeIntro({ square, moveClass, boardWidth, flipped }: BadgeProps) {
  const { cell, size, squareLeft, squareTop, left, top } = badgeGeometry(square, boardWidth, flipped);
  const bigSize = Math.round(cell * 0.62);
  const startLeft = squareLeft + (cell - bigSize) / 2;
  const startTop = squareTop + (cell - bigSize) / 2;
  const introStyle = {
    left: startLeft,
    top: startTop,
    // From the middle of the square to the corner badge: offset of the centers and scale
    '--mb-dx': `${left + size / 2 - (startLeft + bigSize / 2)}px`,
    '--mb-dy': `${top + size / 2 - (startTop + bigSize / 2)}px`,
    '--mb-k': size / bigSize,
  } as CSSProperties;

  return (
    <>
      <div
        className="mb-flash absolute z-[9] pointer-events-none"
        style={{ left: squareLeft, top: squareTop, width: cell, height: cell, background: `${MOVE_CLASS_META[moveClass].color}a0` }}
      />
      <div className="mb-intro absolute z-10 pointer-events-none" style={introStyle}>
        <MoveClassBadge moveClass={moveClass} size={bigSize} animated />
      </div>
    </>
  );
}
