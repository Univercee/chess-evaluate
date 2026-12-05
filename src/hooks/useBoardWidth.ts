import { useEffect, useState } from 'react';

/** Below this viewport width (phones, where the sidebar stacks under the board) the evaluation bar is narrow */
export const COMPACT_BELOW = 728;

export interface BoardLayout {
  /** Board width in px */
  boardWidth: number;
  /** Evaluation bar width: 25px on phones, 40px otherwise */
  barWidth: number;
  /** Gap between the bar and the board */
  gap: number;
  /** The bar's column: bar + gap (player rows and the sidebar are offset or widened by it) */
  column: number;
  /** Phone layout: narrow bar, the evaluation graph spans bar and board */
  compact: boolean;
}

/**
 * Board layout for the screens with a board: the board is the viewport width minus page padding
 * (2 × 16px) and the evaluation bar's column, capped at 600; clamped so a transiently tiny viewport
 * never yields a negative size.
 */
function currentLayout(): BoardLayout {
  const viewport = document.documentElement.clientWidth;
  const compact = viewport < COMPACT_BELOW;
  const barWidth = compact ? 25 : 40;
  const gap = compact ? 6 : 8;
  const column = barWidth + gap;
  const boardWidth = Math.max(120, Math.min(600, viewport - 32 - column));
  return { boardWidth, barWidth, gap, column, compact };
}

const same = (a: BoardLayout, b: BoardLayout) => a.boardWidth === b.boardWidth && a.compact === b.compact;

export function useBoardLayout(): BoardLayout {
  // Measured before the first paint: starting at 600 and shrinking after it shifted the layout (CLS)
  const [layout, setLayout] = useState(currentLayout);
  useEffect(() => {
    const update = () => setLayout((previous) => {
      const next = currentLayout();
      return same(previous, next) ? previous : next;
    });
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return layout;
}
