import { useId } from 'react';
import { Language } from '../i18n';

/** Five-pointed star centered at (cx, cy), pointing up */
function starPoints(cx: number, cy: number, r: number) {
  return Array.from({ length: 10 }, (_, i) => {
    const radius = i % 2 === 0 ? r : r * 0.382;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    return `${(cx + radius * Math.cos(angle)).toFixed(2)},${(cy + radius * Math.sin(angle)).toFixed(2)}`;
  }).join(' ');
}

/**
 * Small flag of a UI language, drawn as SVG (flag emoji don't render on Windows). All flags fill
 * the same box; the wider Union Jack is cropped at the sides.
 */
export function Flag({ language, className = 'w-5 h-3.5' }: { language: Language; className?: string }) {
  const id = useId();
  const common = {
    className: `${className} shrink-0 rounded-[2px] ring-1 ring-black/30`,
    preserveAspectRatio: 'xMidYMid slice',
    'aria-hidden': true,
  } as const;

  if (language === 'ru') {
    return (
      <svg viewBox="0 0 9 6" {...common}>
        <rect width="9" height="2" fill="#fff" />
        <rect y="2" width="9" height="2" fill="#0039a6" />
        <rect y="4" width="9" height="2" fill="#d52b1e" />
      </svg>
    );
  }

  if (language === 'zh') {
    return (
      <svg viewBox="0 0 30 20" {...common}>
        <rect width="30" height="20" fill="#ee1c25" />
        <polygon points={starPoints(5, 5, 3)} fill="#ffff00" />
        {[
          [10, 2],
          [12, 4],
          [12, 7],
          [10, 9],
        ].map(([x, y]) => (
          <polygon key={`${x}-${y}`} points={starPoints(x, y, 1)} fill="#ffff00" />
        ))}
      </svg>
    );
  }

  // English: Union Jack
  return (
    <svg viewBox="0 0 60 30" {...common}>
      <defs>
        <clipPath id={`${id}-flag`}>
          <path d="M0,0 v30 h60 v-30 z" />
        </clipPath>
        <clipPath id={`${id}-saltire`}>
          <path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-flag)`}>
        <path d="M0,0 v30 h60 v-30 z" fill="#012169" />
        <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" strokeWidth="6" />
        <path d="M0,0 L60,30 M60,0 L0,30" clipPath={`url(#${id}-saltire)`} stroke="#c8102e" strokeWidth="4" />
        <path d="M30,0 v30 M0,15 h60" stroke="#fff" strokeWidth="10" />
        <path d="M30,0 v30 M0,15 h60" stroke="#c8102e" strokeWidth="6" />
      </g>
    </svg>
  );
}
