import { memo, useId } from 'react';

export interface BoardArrow {
  from: string;
  to: string;
  color: string;
  /** A tag halfway along the arrow (e.g. the engine line's evaluation): paper or ink, rimmed in its color */
  label?: { text: string; light: boolean };
}

interface BoardArrowsProps {
  arrows: BoardArrow[];
  boardWidth: number;
  flipped: boolean;
}

/**
 * Arrows over a board, drawn like react-chessboard's own. Apart from it, because the engine's arrow
 * changes many times during a search, and new customArrows re-render all 64 squares and every piece.
 */
export const BoardArrows = memo(function BoardArrows({ arrows, boardWidth, flipped }: BoardArrowsProps) {
  const id = useId().replace(/:/g, '');
  const cell = boardWidth / 8;
  const center = (square: string) => {
    const file = square.charCodeAt(0) - 97;
    const rank = Number(square[1]) - 1;
    return { x: ((flipped ? 7 - file : file) + 0.5) * cell, y: ((flipped ? rank : 7 - rank) + 0.5) * cell };
  };
  // Where each arrow is drawn; null for an arrow onto its own square
  const drawn = arrows.map(({ from, to }) => {
    const a = center(from);
    const b = center(to);
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length === 0) return null;
    // Arrows from different squares to the same one end a bit earlier
    const shorter = arrows.some((other) => other.to === to && other.from !== from) ? boardWidth / 16 : boardWidth / 32;
    const k = (length - shorter) / length;
    return { a, end: { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k } };
  });
  // Tags on the arrows: sized by the square, never under 11px text (phones)
  const fontSize = Math.max(11, cell * 0.2);
  const tagHeight = fontSize * 1.55;
  const rim = Math.max(2, boardWidth / 200);
  // A monospace character is ~0.6 em wide
  const tagWidth = (text: string) => text.length * fontSize * 0.62 + fontSize * 0.9;
  // Each tag halfway along its arrow; one that would cover a tag placed before moves along its own
  // arrow, nearest to the middle first (arrows from one piece cross near their middles), and where no
  // place is clear, to the one that overlaps least. Shorter arrows are placed first: they have the
  // least room to move
  const tags: ({ x: number; y: number; width: number } | null)[] = arrows.map(() => null);
  const PLACES = [0.5, 0.6, 0.4, 0.7, 0.3, 0.8, 0.2, 0.9];
  const length = (i: number) => {
    const at = drawn[i];
    return at ? Math.hypot(at.end.x - at.a.x, at.end.y - at.a.y) : 0;
  };
  const order = arrows.map((_, i) => i).sort((i, j) => length(i) - length(j));
  for (const i of order) {
    const at = drawn[i];
    const { label } = arrows[i];
    if (!at || !label) continue;
    const width = tagWidth(label.text);
    const along = (t: number) => ({ x: at.a.x + (at.end.x - at.a.x) * t, y: at.a.y + (at.end.y - at.a.y) * t, width });
    // Overlapping area with the tags placed before (0: clear)
    const overlap = (p: { x: number; y: number }) =>
      tags.reduce((sum, o) => {
        if (!o) return sum;
        const dx = (o.width + width) / 2 + rim - Math.abs(o.x - p.x);
        const dy = tagHeight + rim - Math.abs(o.y - p.y);
        return sum + (dx > 0 && dy > 0 ? dx * dy : 0);
      }, 0);
    let best = along(0.5);
    let bestOverlap = overlap(best);
    for (const t of PLACES) {
      if (bestOverlap === 0) break;
      const place = along(t);
      const covered = overlap(place);
      if (covered < bestOverlap) [best, bestOverlap] = [place, covered];
    }
    tags[i] = best;
  }
  return (
    <svg className="absolute inset-0 z-10 pointer-events-none" width={boardWidth} height={boardWidth} aria-hidden data-arrows>
      {arrows.map(({ color }, i) => {
        const at = drawn[i];
        if (!at) return null;
        return (
          <g key={i}>
            <marker id={`${id}-${i}`} markerWidth="2" markerHeight="2.5" refX="1.25" refY="1.25" orient="auto">
              <polygon points="0.3 0, 2 1.25, 0.3 2.5" fill={color} />
            </marker>
            <line
              x1={at.a.x}
              y1={at.a.y}
              x2={at.end.x}
              y2={at.end.y}
              opacity={0.65}
              stroke={color}
              strokeWidth={boardWidth / 40}
              markerEnd={`url(#${id}-${i})`}
            />
          </g>
        );
      })}
      {/* The evaluation tags, over every arrow: set into the arrow (its color as their rim), with the
          score as the best lines panel writes and colors it (paper while White is ahead or level,
          ink while Black is) */}
      {arrows.map(({ color, label }, i) => {
        const tag = tags[i];
        if (!tag || !label) return null;
        return (
          <g key={`label-${i}`}>
            <rect
              x={tag.x - tag.width / 2}
              y={tag.y - tagHeight / 2}
              width={tag.width}
              height={tagHeight}
              rx={tagHeight / 2}
              fill={label.light ? '#eee7d7' : '#070a10'}
              stroke={color}
              strokeWidth={rim}
            />
            <text
              x={tag.x}
              y={tag.y}
              textAnchor="middle"
              dominantBaseline="central"
              fill={label.light ? '#0b0f17' : '#eee7d7'}
              fontSize={fontSize}
              fontWeight={700}
              className="font-mono"
            >
              {label.text}
            </text>
          </g>
        );
      })}
    </svg>
  );
});
