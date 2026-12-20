import { CUES, Cue } from './cues';

/**
 * Plays the sounds. Nothing exists until a screen with sound on is open (listen) and the visitor has
 * made a gesture, which browsers require; then the sounds are made one by one while the page is idle
 * (synth.ts, a separate chunk), each a ready AudioBuffer. Playing one only starts a source node: the
 * audio thread keeps the time of delayed sounds, so the page's work doesn't shift them. A sound that
 * isn't ready, or comes too late, is skipped; sound never holds anything up.
 */

const MAX_VOICES = 6;
/** The audio thread is stopped after this long without a sound, for the battery */
const IDLE_MS = 20_000;
/** A sound that had to wait for the context longer than this is dropped */
const MAX_LATE_MS = 150;
const FADE_S = 0.03;

/** Sounds that end together: the special move's own, its animations', and the end of the game */
export type SoundGroup = 'class' | 'animation' | 'end';

interface Voice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  group?: SoundGroup;
  /** When it starts (the context's time): a sound scheduled ahead isn't heard yet */
  at: number;
}

let context: AudioContext | null = null;
let output: AudioNode | null = null;
let loading: Promise<void> | null = null;
const buffers = new Map<Cue, AudioBuffer>();
let voices: Voice[] = [];
/** Open screens with sound on */
let listeners = 0;
let isBroken = false;
let lastUsed = 0;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
/** Changes when a group is stopped, for its sounds still waiting for the context */
const runs: Record<SoundGroup, number> = { class: 0, animation: 0, end: 0 };

const whenIdle = () =>
  new Promise<void>((resolve) => {
    if ('requestIdleCallback' in window) requestIdleCallback(() => resolve(), { timeout: 1000 });
    else setTimeout(resolve, 50); // Safari
  });

async function prepare() {
  const { renderCue } = await import('./synth');
  for (const cue of CUES) {
    await whenIdle();
    buffers.set(cue, await renderCue(cue));
  }
}

/** Keeps the context running for a while; one timer, re-armed only when it fires */
function touch() {
  lastUsed = performance.now();
  idleTimer ??= setTimeout(checkIdle, IDLE_MS);
}
function checkIdle() {
  idleTimer = undefined;
  const left = IDLE_MS - (performance.now() - lastUsed);
  if (left > 0) idleTimer = setTimeout(checkIdle, left);
  else suspend();
}
const suspend = () => void context?.suspend().catch(() => {});

/** Creates the context or wakes it. Called from a gesture. */
function unlock() {
  if (isBroken) return;
  try {
    if (!context) {
      // Mixes with the visitor's music and follows the phone's silent switch (Safari)
      const session = (navigator as { audioSession?: { type: string } }).audioSession;
      if (session) session.type = 'ambient';
      context = new AudioContext({ latencyHint: 'interactive' });
      // Overlapping sounds are held down rather than clipped
      const compressor = context.createDynamicsCompressor();
      compressor.threshold.value = -12;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.002;
      compressor.release.value = 0.12;
      compressor.connect(context.destination);
      output = compressor;
      document.addEventListener('visibilitychange', () => document.hidden && suspend());
    }
    // Also after "interrupted" (a call, Siri)
    if (context.state !== 'running') void context.resume().catch(() => {});
    loading ??= prepare().catch(() => {
      isBroken = true;
    });
    touch();
  } catch {
    isBroken = true; // no Web Audio: the site is silent
  }
}

const onGesture = () => {
  if (context?.state !== 'running' || !loading) unlock();
};
// pointerup alone isn't enough for every Safari
const GESTURES = ['pointerup', 'touchend', 'click', 'keydown'] as const;

/** A screen with sound on is open: the next gesture starts the sound. Returns the opposite. */
export function listen(): () => void {
  if (listeners++ === 0) GESTURES.forEach((type) => window.addEventListener(type, onGesture, { capture: true, passive: true }));
  return () => {
    if (--listeners === 0) GESTURES.forEach((type) => window.removeEventListener(type, onGesture, { capture: true }));
  };
}

interface PlayOptions {
  delayMs?: number;
  volume?: number;
  /** stopSounds(group) ends it */
  group?: SoundGroup;
}

function start(cue: Cue, delayMs: number, volume: number, group?: SoundGroup) {
  const buffer = buffers.get(cue);
  if (!context || !output || !buffer) return;
  // Only sounds already heard count: an effect schedules its sounds ahead all at once (Already Dead: a
  // voice and a stamp per character), and those must not push each other out before they start
  const at = context.currentTime + Math.max(0, delayMs) / 1000;
  const sounding = voices.filter((voice) => voice.at <= context!.currentTime);
  if (sounding.length >= MAX_VOICES) fade(sounding[0]);
  const source = context.createBufferSource();
  const gain = context.createGain();
  source.buffer = buffer;
  gain.gain.value = volume;
  source.connect(gain).connect(output);
  const voice = { source, gain, group, at };
  source.onended = () => {
    gain.disconnect();
    voices = voices.filter((v) => v !== voice);
  };
  voices.push(voice);
  source.start(at);
}

function fade(voice: Voice) {
  if (!context) return;
  voices = voices.filter((v) => v !== voice);
  const now = context.currentTime;
  voice.gain.gain.setValueAtTime(voice.gain.gain.value, now);
  voice.gain.gain.linearRampToValueAtTime(0, now + FADE_S);
  voice.source.stop(now + FADE_S);
}

export function play(cue: Cue, { delayMs = 0, volume = 1, group }: PlayOptions = {}) {
  if (!context || isBroken || document.hidden) return;
  touch();
  if (context.state === 'running') {
    start(cue, delayMs, volume, group);
    return;
  }
  const asked = performance.now();
  const run = group && runs[group];
  context
    .resume()
    .then(() => {
      const waited = performance.now() - asked;
      if (waited - delayMs > MAX_LATE_MS || (group && run !== runs[group])) return;
      start(cue, delayMs - waited, volume, group);
    })
    .catch(() => {});
}

/** Ends a group's sounds (another move is shown, the screen is left, sound or animations are turned off) */
export function stopSounds(group: SoundGroup) {
  runs[group]++;
  voices.filter((voice) => voice.group === group).forEach(fade);
}

/**
 * From a click: starts the sound and plays the cue once it is ready (the sound switches preview a move,
 * a new game on the Play screen sounds its start)
 */
export function preview(cue: Cue = 'move') {
  unlock();
  const asked = performance.now();
  const attempt = () => {
    if (buffers.has(cue)) play(cue);
    else if (!isBroken && performance.now() - asked < 1500) setTimeout(attempt, 50);
  };
  attempt();
}

/**
 * From a click: starts the sound and resolves once these cues are ready, so a demo started by that
 * click is heard from its first sound (the sounds are made only after the first gesture). Resolves
 * anyway after `timeoutMs`, and at once without Web Audio.
 */
export function whenReady(cues: Cue[], timeoutMs = 2000): Promise<void> {
  unlock();
  const asked = performance.now();
  return new Promise((resolve) => {
    const check = () => {
      if (isBroken || cues.every((cue) => buffers.has(cue)) || performance.now() - asked >= timeoutMs) resolve();
      else setTimeout(check, 50);
    };
    check();
  });
}
