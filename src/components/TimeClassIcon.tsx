import { Hourglass, LucideProps, Rocket, Send, Sun, Timer, Turtle, Zap } from 'lucide-react';
import type { ComponentType } from 'react';
import { t, TranslationKey } from '../i18n';

/** Labels of the platforms' time classes (Chess.com: bullet…daily; Lichess: ultraBullet…correspondence) */
const TIME_CLASS_KEYS: Record<string, TranslationKey> = {
  ultraBullet: 'tc.ultraBullet',
  bullet: 'tc.bullet',
  blitz: 'tc.blitz',
  rapid: 'tc.rapid',
  classical: 'tc.classical',
  daily: 'tc.daily',
  correspondence: 'tc.correspondence',
};

/** A time class's name in the current language; an unknown one as it came */
export const timeClassLabel = (timeClass: string) => (TIME_CLASS_KEYS[timeClass] ? t(TIME_CLASS_KEYS[timeClass]) : timeClass);

/** A bullet, drawn like lucide's icons (lucide has none) */
function Bullet({ size = 24, strokeWidth = 2, ...props }: LucideProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      {/* Tilted up and to the right: the tip, the body and the base */}
      <g transform="rotate(45 12 12)">
        <path d="M9 9c0-3.5 1.3-6 3-7 1.7 1 3 3.5 3 7v8H9z" />
        <path d="M8 17h8v4H8z" />
      </g>
    </svg>
  );
}

const ICONS: Record<string, ComponentType<LucideProps>> = {
  ultraBullet: Rocket,
  bullet: Bullet,
  blitz: Zap,
  rapid: Timer,
  classical: Turtle,
  daily: Sun,
  correspondence: Send,
};

/** Each time class's color: light tints, 8:1 or more on the dark cards (gray-800), lighter than the move classes' colors */
export const TIME_CLASS_COLORS: Record<string, string> = {
  ultraBullet: '#c4a1ff',
  bullet: '#f2b84b',
  blitz: '#ffd84d',
  rapid: '#86d66b',
  classical: '#6ec8e8',
  daily: '#ffa95c',
  correspondence: '#a9b8ff',
};

/** The icon of a time class, in its color; none for an unknown one */
export function TimeClassIcon({ timeClass, className = 'w-3.5 h-3.5' }: { timeClass?: string; className?: string }) {
  const Icon = timeClass ? ICONS[timeClass] : undefined;
  if (!Icon || !timeClass) return null;
  return <Icon className={`shrink-0 ${className}`} style={{ color: TIME_CLASS_COLORS[timeClass] }} aria-hidden />;
}
