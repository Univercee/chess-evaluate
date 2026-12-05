import type { MoveClass } from '../review/classify';

/**
 * The move effects the animations page shows, each with the class the classic pack plays it for
 * (src/fx/packs.ts). Plain data, so it is tested without a browser.
 */
export const DEMOS: { moveClass: MoveClass; effect: string }[] = [
  { moveClass: 'brilliant', effect: 'quake' },
  { moveClass: 'only', effect: 'iaido' },
  { moveClass: 'blunder', effect: 'barrier' },
];
