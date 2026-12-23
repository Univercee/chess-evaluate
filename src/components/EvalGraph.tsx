import { memo, MouseEvent, useLayoutEffect, useRef, useState } from 'react';
import { MoveClass } from '../review/classify';
import { MOVE_CLASS_META } from './MoveClassBadge';
import { t, useLanguage } from '../i18n';

interface EvalGraphProps {
  /** White's win-% per position (index = ply); null until evaluated */
  whiteWin: (number | null)[];
  /** Class per game move (index = ply - 1) */
  classes: (MoveClass | null)[];
  /** Current game move index (ply shown on the board) */
  currentMoveIndex: number;
  /** Go to the position after the given ply (0 = start) */
  onJump: (ply: number) => void;
  /** Board seen from Black: White's area is on top */
  flipped?: boolean;
  className?: string;
}

const HEIGHT = 64;
/** Classes marked with a dot on the graph */
const MARKED: MoveClass[] = ['brilliant', 'only', 'inaccuracy', 'mistake', 'miss', 'blunder'];

/**
 * White's winning chances over the game, like the evaluation bar laid on its side.
 * Click or drag to go to a move; notable moves are marked with their class color.
 * As wide as its container.
 */
export const EvalGraph = memo(function EvalGraph({ whiteWin, classes, currentMoveIndex, onJump, flipped = false, className = '' }: EvalGraphProps) {
  // Memoized, so it follows the language itself
  useLanguage();
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    // 0 while the screen is hidden: keep the last width
    const measure = () => box.clientWidth > 0 && setWidth(box.clientWidth);
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(box);
    return () => resize.disconnect();
  }, []);
  const [isDragging, setIsDragging] = useState(false);
  // A drag reports every pixel: jump only when it reaches another move
  const lastJump = useRef(-1);
  const plies = Math.max(1, whiteWin.length - 1);
  const x = (ply: number) => (ply / plies) * width;
  // White's share grows from the bottom (or from the top when flipped), as on the bar
  const y = (win: number) => (flipped ? (win / 100) * HEIGHT : HEIGHT - (win / 100) * HEIGHT);

  // Evaluated positions only (they arrive in order); the area closes at the 50 % line
  const evaluated = whiteWin.findIndex((win) => win === null);
  const points = whiteWin.slice(0, evaluated === -1 ? undefined : evaluated) as number[];
  const line = points.map((win, ply) => `${x(ply).toFixed(1)},${y(win).toFixed(1)}`).join(' ');
  const baseline = flipped ? 0 : HEIGHT;
  const area = points.length ? `0,${baseline} ${line} ${x(points.length - 1).toFixed(1)},${baseline}` : '';

  const jumpTo = (e: MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ply = Math.round(((e.clientX - rect.left) / rect.width) * plies);
    const target = Math.max(0, Math.min(plies, ply));
    if (target === lastJump.current) return;
    lastJump.current = target;
    onJump(target);
  };

  return (
    <div ref={boxRef} className={className} style={{ height: HEIGHT }}>
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          viewBox={`0 0 ${width} ${HEIGHT}`}
          role="img"
          aria-label={t('review.graph')}
          // Black's area a shade lighter than the page, with a ring, so it doesn't merge with the background
          className="block rounded-md bg-side-black-raised ring-1 ring-gray-600 cursor-pointer select-none touch-none"
          onPointerDown={(e) => {
            lastJump.current = -1;
            setIsDragging(true);
            e.currentTarget.setPointerCapture(e.pointerId);
            jumpTo(e);
          }}
          onPointerMove={(e) => isDragging && jumpTo(e)}
          onPointerUp={() => setIsDragging(false)}
          onPointerCancel={() => setIsDragging(false)}
        >
          {area && <polygon points={area} className="fill-side-white-dim" />}
          <line x1={0} x2={width} y1={HEIGHT / 2} y2={HEIGHT / 2} className="stroke-gray-500" strokeWidth={1} opacity={0.5} />
          <line
            x1={x(currentMoveIndex)}
            x2={x(currentMoveIndex)}
            y1={0}
            y2={HEIGHT}
            className="stroke-glow"
            strokeWidth={1.5}
          />
          {points.map((win, ply) => {
            const moveClass = ply > 0 ? classes[ply - 1] : null;
            if (!moveClass || !MARKED.includes(moveClass)) return null;
            return (
              <circle
                key={ply}
                cx={x(ply)}
                cy={y(win)}
                r={3.5}
                fill={MOVE_CLASS_META[moveClass].color}
                className="stroke-gray-900"
                strokeWidth={1}
              >
                <title>{t(MOVE_CLASS_META[moveClass].label)}</title>
              </circle>
            );
          })}
        </svg>
      )}
    </div>
  );
});
