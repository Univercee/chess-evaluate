import type { Square } from 'chess.js';
import type { Box } from './tapMove';

/**
 * Where the last finger on the page was, for boards to tell which square a tap or a drop that missed
 * its target meant. Touch events (not pointer events): while a piece is dragged the browser may cancel
 * the pointer and send no more of them, but it keeps sending touch events. Listened to once, on the
 * whole document, passively.
 */
let last: { x: number; y: number; at: number } | null = null;
let listening = false;

function record(event: TouchEvent) {
  const touch = event.touches[0] ?? event.changedTouches[0];
  if (touch) last = { x: touch.clientX, y: touch.clientY, at: Date.now() };
}

export function trackTouches() {
  if (listening || typeof document === 'undefined') return;
  listening = true;
  for (const type of ['touchstart', 'touchmove', 'touchend'] as const) {
    document.addEventListener(type, record, { capture: true, passive: true });
  }
}

/** How recent a touch must be to be the one a tap or drop came from */
const RECENT_MS = 1000;

/** The point of a touch that just ended, or null when the last tap or drop wasn't a finger's */
export function lastTouch(now = Date.now()): { x: number; y: number } | null {
  return last && now - last.at < RECENT_MS ? last : null;
}

/**
 * The boxes of `squares` on the board under (x, y): react-chessboard marks each square with
 * `data-square` inside its `data-boardid` root (several boards can be in the page). Empty when the
 * point isn't on a board.
 */
export function squareBoxes(x: number, y: number, squares: Square[]): Map<Square, Box> {
  const boxes = new Map<Square, Box>();
  const square = document.elementsFromPoint(x, y).find((el) => el.hasAttribute('data-square'));
  const board = square?.closest('[data-boardid]');
  if (!board) return boxes;
  for (const name of squares) {
    const el = board.querySelector(`[data-square="${name}"]`);
    if (el) boxes.set(name, el.getBoundingClientRect());
  }
  return boxes;
}
