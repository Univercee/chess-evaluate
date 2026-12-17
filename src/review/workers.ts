/**
 * How many engine workers a game review runs at once. Every position is searched on its own (a
 * cleared hash, the whole game sent), so the workers' results are the same as one worker's, only
 * sooner. Measured on a desktop (40 positions of a real game, Stockfish 19 Lite): 1 worker 18 s,
 * 2 12.6 s, 4 7.1 s, 6 5.5 s; a worker starts in ~0.15-0.5 s, about one position's search.
 *
 * - one core is left to the page and the live analysis;
 * - at most MAX_WORKERS: past that the cores slow each other down (shared clock and memory);
 * - phones and tablets at most TOUCH_MAX_WORKERS: each worker holds its own engine and network in
 *   memory (a tab using too much is closed by iOS), and a phone runs hot and slows down on all cores;
 * - with little memory reported (navigator.deviceMemory, Chromium only) fewer still;
 * - at least POSITIONS_PER_WORKER positions each, so a short game doesn't start workers for nothing.
 */
export const MAX_WORKERS = 6;
export const TOUCH_MAX_WORKERS = 2;
export const POSITIONS_PER_WORKER = 4;

export interface DeviceInfo {
  /** Logical cores (navigator.hardwareConcurrency), if known */
  cores?: number;
  /** Approximate memory in GB (navigator.deviceMemory), if known */
  memoryGb?: number;
  /** The main pointer is a finger: a phone or a tablet */
  touch: boolean;
}

export function reviewWorkerCount(positions: number, device: DeviceInfo): number {
  const byCores = device.cores ? device.cores - 1 : 2;
  const byDevice = device.touch ? TOUCH_MAX_WORKERS : MAX_WORKERS;
  const byMemory = device.memoryGb === undefined ? Infinity : device.memoryGb <= 2 ? 1 : device.memoryGb <= 4 ? 2 : Infinity;
  const byPositions = Math.ceil(positions / POSITIONS_PER_WORKER);
  return Math.max(1, Math.min(byCores, byDevice, byMemory, byPositions));
}

/** What the browser tells about the device */
export function deviceInfo(): DeviceInfo {
  const nav = typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { deviceMemory?: number });
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return { cores: nav?.hardwareConcurrency || undefined, memoryGb: nav?.deviceMemory, touch: coarse };
}
