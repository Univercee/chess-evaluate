/** Steps closer together than this count as flipping through moves */
export const FAST_STEP_MS = 350;

export interface ShownMove {
  index: number;
  /** When it was shown (ms) */
  at: number;
}

/**
 * Whether the move now shown gets the full effects: only a single step forward, at a normal pace.
 * A step back, a jump (the graph, "last move", a new game) or quick steps get the light version,
 * so the big effects don't replay over and over while the user moves around the game.
 */
export function navigationIntensity(previous: ShownMove | null, index: number, now: number): 'full' | 'light' {
  if (!previous) return 'light';
  return index === previous.index + 1 && now - previous.at >= FAST_STEP_MS ? 'full' : 'light';
}
