import { memo, useId } from 'react';

export interface BoardArrow {
  from: string;
  to: string;
  color: string;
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
  return (
    <svg className="absolute inset-0 z-10 pointer-events-none" width={boardWidth} height={boardWidth} aria-hidden>
      {arrows.map(({ from, to, color }, i) => {
        const a = center(from);
        const b = center(to);
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        if (length === 0) return null;
        // Arrows from different squares to the same one end a bit earlier
        const shorter = arrows.some((other) => other.to === to && other.from !== from) ? boardWidth / 16 : boardWidth / 32;
        const k = (length - shorter) / length;
        return (
          <g key={i}>
            <marker id={`${id}-${i}`} markerWidth="2" markerHeight="2.5" refX="1.25" refY="1.25" orient="auto">
              <polygon points="0.3 0, 2 1.25, 0.3 2.5" fill={color} />
            </marker>
            <line
              x1={a.x}
              y1={a.y}
              x2={a.x + (b.x - a.x) * k}
              y2={a.y + (b.y - a.y) * k}
              opacity={0.65}
              stroke={color}
              strokeWidth={boardWidth / 40}
              markerEnd={`url(#${id}-${i})`}
            />
          </g>
        );
      })}
    </svg>
  );
});
