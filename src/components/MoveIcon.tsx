import { CSSProperties, ReactNode, useId } from 'react';
import { MoveClass } from '../review/evaluation';

/**
 * Vector icons for every move class, a simplified version of the painted set: a shaded disc with a
 * cream symbol and a glow. Five of them can animate (ANIMATED_CLASSES), in two families:
 * - brilliant / only: the glow pulses; brilliant pulses wider and adds turning rays and a shine;
 * - mistake / miss / blunder: the glow flashes, stronger in that order; blunder's cracks flicker.
 * The keyframes live in index.css (`mc-*`); they run only with `animated` and not for people who
 * ask for reduced motion.
 *
 * Geometry matches the bitmaps: the disc (r 50) takes 64.5% of the view box, the rest is glow.
 */

/** Classes with an animation; the others are always still */
export const ANIMATED_CLASSES: MoveClass[] = ['brilliant', 'only', 'mistake', 'miss', 'blunder'];

interface Palette {
  /** Disc gradient: highlight, body, rim */
  light: string;
  body: string;
  dark: string;
  glow: string;
}

const PALETTES: Record<MoveClass, Palette> = {
  brilliant: { light: '#74e4dc', body: '#1baca6', dark: '#0a5552', glow: '#2fe3d8' },
  only: { light: '#a6d8ff', body: '#4fa6ee', dark: '#1d5c9e', glow: '#74c0ff' },
  best: { light: '#8be08f', body: '#4fb35a', dark: '#1f6a2a', glow: '#5fd06a' },
  excellent: { light: '#a3d697', body: '#6aa860', dark: '#2f5f2a', glow: '#7cc26f' },
  good: { light: '#cde39c', body: '#a1c270', dark: '#56702f', glow: '#b3d47f' },
  book: { light: '#e0c0a6', body: '#b58a6c', dark: '#5c3d28', glow: '#c9a184' },
  forced: { light: '#d3d8e2', body: '#9ca3af', dark: '#4b5260', glow: '#b8bfcc' },
  inaccuracy: { light: '#e9c47e', body: '#c99a45', dark: '#6e4e17', glow: '#e0b050' },
  mistake: { light: '#f7b071', body: '#e07a2c', dark: '#7a3a10', glow: '#ff9a45' },
  miss: { light: '#f0806a', body: '#d0452f', dark: '#6a1a10', glow: '#ff5a3d' },
  blunder: { light: '#ec5a55', body: '#b8262b', dark: '#5c1015', glow: '#ff3b3b' },
};

const CREAM = '#fbf1dc';

/** "!" centered at x, with its bar from y -30 to 8 and the dot below */
function Exclamation({ x = 0, scale = 1 }: { x?: number; scale?: number }) {
  return (
    <g transform={`translate(${x} 0) scale(${scale})`}>
      <path d="M-7.5 -31 h15 l-3 39 h-9 z" />
      <circle cx="0" cy="21" r="7" />
    </g>
  );
}

/** Points of a five-pointed star centered at (cx, cy), pointing up */
function starPoints(cx: number, cy: number, outer: number, inner: number) {
  return Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
  }).join(' ');
}

/** "?" drawn as a stroke, centered at x */
function Question({ x = 0, scale = 1 }: { x?: number; scale?: number }) {
  return (
    <g transform={`translate(${x} 0) scale(${scale})`}>
      <path
        d="M-14 -13 C-14 -30 14 -31 14 -14 C14 -3 1 -2 1 9"
        fill="none"
        stroke="currentColor"
        strokeWidth="10"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="1" cy="24" r="6.5" />
    </g>
  );
}

function Symbol({ moveClass }: { moveClass: MoveClass }) {
  switch (moveClass) {
    case 'best':
      return <polygon points={starPoints(0, 3, 32, 13)} strokeLinejoin="round" />;
    case 'excellent':
      return (
        <path d="M-24 2 L-8 18 L24 -15" fill="none" stroke="currentColor" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
      );
    case 'good':
      // Thumbs up: cuff on the left, fist with the thumb raised
      return (
        <>
          <rect x="-30" y="-6" width="11" height="32" rx="2.5" />
          <path d="M-15 -6 L-4 -29 C-1 -35 9 -33 8 -25 L5 -10 H21 C27 -10 31 -5 29 1 L24 20 C23 24 20 26 16 26 H-15 Z" />
        </>
      );
    case 'book':
      // An open book: two pages meeting at the spine
      return (
        <>
          <path d="M-3 -17 C-12 -25 -24 -25 -33 -21 V18 C-24 14 -12 14 -3 22 Z" />
          <path d="M3 -17 C12 -25 24 -25 33 -21 V18 C24 14 12 14 3 22 Z" />
        </>
      );
    case 'forced':
      return (
        <path
          d="M-20 -17 L-4 0 L-20 17 M2 -17 L18 0 L2 17"
          fill="none"
          stroke="currentColor"
          strokeWidth="10"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    case 'inaccuracy':
      return (
        <>
          <Question x={-12} scale={0.74} />
          <Exclamation x={17} scale={0.8} />
        </>
      );
    case 'brilliant':
      return (
        <>
          <Exclamation x={-13} scale={0.92} />
          <Exclamation x={13} scale={0.92} />
        </>
      );
    case 'only':
      return <Exclamation />;
    case 'mistake':
      return <Question />;
    case 'miss':
      return (
        <g transform="rotate(45)">
          <rect x="-6.5" y="-30" width="13" height="60" rx="5" />
          <rect x="-30" y="-6.5" width="60" height="13" rx="5" />
        </g>
      );
    case 'blunder':
      return (
        <>
          <Question x={-14.5} scale={0.66} />
          <Question x={14.5} scale={0.66} />
        </>
      );
    default:
      return null;
  }
}

/** Blunder's shattered disc: crack lines from near the center */
const CRACKS = 'M-4 -6 L-22 -18 L-34 -14 M-22 -18 L-26 -38 M6 4 L24 14 L40 8 M24 14 L28 36 M-6 6 L-18 26 L-12 44 M8 -8 L18 -30 L34 -34';

interface MoveIconProps {
  moveClass: MoveClass;
  /** Edge length of the whole image (disc + glow) in px */
  size: number;
  /** Play the animation (only classes in ANIMATED_CLASSES have one) */
  animated?: boolean;
}

export function MoveIcon({ moveClass, size, animated = false }: MoveIconProps) {
  const id = useId().replace(/:/g, '');
  const p = PALETTES[moveClass];
  const isAnimated = animated && ANIMATED_CLASSES.includes(moveClass);

  const halo = (
    <>
      <defs>
        <radialGradient id={`${id}-glow`}>
          <stop offset="0.55" stopColor={p.glow} stopOpacity="0.55" />
          <stop offset="0.75" stopColor={p.glow} stopOpacity="0.18" />
          <stop offset="1" stopColor={p.glow} stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle r="77" fill={`url(#${id}-glow)`} />
    </>
  );
  // For brilliant, behind the disc
  const rays = moveClass === 'brilliant' && (
    <g stroke={p.light} strokeLinecap="round">
      {Array.from({ length: 8 }, (_, i) => (
        <line key={i} x1="0" y1="-56" x2="0" y2={i % 2 ? -66 : -74} strokeWidth={i % 2 ? 2 : 3} transform={`rotate(${i * 45})`} />
      ))}
    </g>
  );
  const disc = (
    <>
      <defs>
        <radialGradient id={`${id}-disc`} cx="0.38" cy="0.32" r="0.75">
          <stop offset="0" stopColor={p.light} />
          <stop offset="0.55" stopColor={p.body} />
          <stop offset="1" stopColor={p.dark} />
        </radialGradient>
      </defs>
      <circle r="50" fill={`url(#${id}-disc)`} />
      <circle r="48.5" fill="none" stroke={p.light} strokeOpacity="0.45" strokeWidth="3" />
      <circle r="50" fill="none" stroke={p.dark} strokeWidth="2" />
    </>
  );
  const cracks = moveClass === 'blunder' && (
    <path d={CRACKS} fill="none" stroke={p.dark} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
  );
  // Symbol with a soft shadow
  const symbol = (
    <>
      <g fill="#000" color="#000" opacity="0.35" transform="translate(0 2.5)">
        <Symbol moveClass={moveClass} />
      </g>
      <g fill={CREAM}>
        <Symbol moveClass={moveClass} />
      </g>
    </>
  );
  const svg = (content: ReactNode) => (
    <svg viewBox="-77.5 -77.5 155 155" width={size} height={size} aria-hidden style={{ color: CREAM, overflow: 'visible', display: 'block' }}>
      {content}
    </svg>
  );

  if (!isAnimated) return svg(<>{halo}{rays}{disc}{cracks}{symbol}</>);

  // Animated: each moving part is its own HTML layer. Safari repaints a whole SVG on every frame when
  // something inside it animates; a layer's transform and opacity are moved by the compositor.
  return (
    <span className={`mc-icon mc-animated mc-${moveClass}`} style={{ width: size, height: size, '--mc-size': `${size}px` } as CSSProperties}>
      <span className="mc-layer mc-halo">{svg(halo)}</span>
      {rays && (
        <span className="mc-layer mc-twinkle">
          <span className="mc-layer mc-rays">{svg(rays)}</span>
        </span>
      )}
      <span className="mc-layer">{svg(disc)}</span>
      {cracks && <span className="mc-layer mc-cracks">{svg(cracks)}</span>}
      <span className="mc-layer">{svg(symbol)}</span>
      {moveClass === 'brilliant' && (
        <span className="mc-shine">
          <span className="mc-sweep" />
        </span>
      )}
    </span>
  );
}
