import { CSSProperties } from 'react';
import { MoveClass } from '../review/classify';
import { MOVE_CLASS_META, MoveClassBadge } from './MoveClassBadge';
import { BlunderCube } from './BlunderCube';

/** Classes whose badge first pops up over the square, then moves to its corner */
const INTRO_CLASSES: MoveClass[] = ['brilliant', 'only', 'blunder'];

interface BoardMoveBadgeProps {
  /** Destination square of the move, e.g. "e4" */
  square: string;
  moveClass: MoveClass;
  boardWidth: number;
  /** Board seen from Black */
  flipped: boolean;
}

/**
 * Move-class badge on the board, on the top-right corner of the move's destination square (kept
 * inside the board), animated. For brilliant / only move / blunder it has an intro: the square
 * flashes in the class color while a large badge pops up in its middle, then shrinks into the
 * corner. The badge is drawn large and scaled down (not up), so it stays sharp. Keyframes mb-* are
 * in index.css. Remount it (change its key) to replay the intro.
 */
export function BoardMoveBadge({ square, moveClass, boardWidth, flipped }: BoardMoveBadgeProps) {
  const cell = boardWidth / 8;
  const size = Math.max(18, Math.round(cell * 0.4));
  // Column/row of the square as displayed: a1 is bottom-left, or top-right when flipped
  const fileIndex = square.charCodeAt(0) - 97;
  const rankNumber = Number(square[1]);
  const file = flipped ? 7 - fileIndex : fileIndex;
  const rank = flipped ? 9 - rankNumber : rankNumber;
  // Final place: the square's top-right corner
  const left = Math.min((file + 1) * cell - size * 0.65, boardWidth - size);
  const top = Math.max((8 - rank) * cell - size * 0.35, 0);

  if (!INTRO_CLASSES.includes(moveClass)) {
    return (
      <div className="absolute z-10 pointer-events-none drop-shadow" style={{ left, top }}>
        <MoveClassBadge moveClass={moveClass} size={size} animated />
      </div>
    );
  }

  const squareLeft = file * cell;
  const squareTop = (8 - rank) * cell;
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
      {/* Blunder: a red barrier rises around the board and traps it */}
      {moveClass === 'blunder' && <BlunderCube size={boardWidth} />}
      <div
        className="mb-flash absolute z-[9] pointer-events-none"
        style={{ left: squareLeft, top: squareTop, width: cell, height: cell, background: `${MOVE_CLASS_META[moveClass].color}a0` }}
      />
      <div className="mb-intro absolute z-10 pointer-events-none drop-shadow" style={introStyle}>
        <MoveClassBadge moveClass={moveClass} size={bigSize} animated />
      </div>
    </>
  );
}
