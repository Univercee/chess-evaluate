import { DEAD_SPOKEN } from '../fx/dead';
import DEAD_VOICE_WAV from '../assets/sound/dead-voice.wav';
import MOVE_WAV from '../assets/sound/move.wav';
import NANI_WAV from '../assets/sound/nani-voice.wav';
import type { Cue } from './cues';

/**
 * Makes the sounds. Moves, captures and castling are recorded hits (HITS); the rest is made in code:
 * each cue is a small graph rendered once, off the main thread, by an OfflineAudioContext. "Ink and
 * blade": dry, short, quiet. Those are then brought to their own peak level (so nothing clips whatever
 * their layers add up to) and their edges are faded; recordings play as they are.
 */

const RATE = 44100;

/** The table's resonances: Hz, level, seconds until gone. Inharmonic, as a board's are */
const TABLE_MODES = [
  [235, 0.35, 0.15],
  [540, 1, 0.22],
  [870, 0.8, 0.18],
  [1390, 0.6, 0.13],
  [2180, 0.45, 0.085],
  [3350, 0.28, 0.05],
] as const;

/** A wooden piece: many close resonances, dying so fast that none is heard as a note */
const PIECE_MODES = [
  [290, 0.5, 0.085],
  [510, 0.6, 0.075],
  [830, 0.75, 0.075],
  [1190, 0.95, 0.07],
  [1630, 1, 0.06],
  [2150, 0.7, 0.05],
  [2890, 0.45, 0.036],
  [4100, 0.22, 0.024],
] as const;

/** The resonances add up: keeps a knock in proportion to the other layers of a sound */
const KNOCK_LEVEL = 0.35;

/** A graph under construction: helpers that add layers to one offline context */
class Sketch {
  private static noiseData: Float32Array<ArrayBuffer> | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  constructor(readonly ctx: OfflineAudioContext) {}

  /** A gain that jumps to `peak` in `attack` and dies away by `at + length` */
  private envelope(at: number, length: number, peak: number, attack: number) {
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, 0);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(peak, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    gain.connect(this.ctx.destination);
    return gain;
  }

  /** A tone, gliding from `from` to `to` Hz */
  tone(at: number, length: number, from: number, peak: number, { to = from, attack = 0.004, type = 'sine' as OscillatorType } = {}) {
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + length);
    osc.connect(this.envelope(at, length, peak, attack));
    osc.start(at);
    osc.stop(at + length);
  }

  /** Filtered noise, the filter sweeping from `from` to `to` Hz */
  noise(at: number, length: number, from: number, peak: number, { to = from, q = 1, attack = 0.002, type = 'bandpass' as BiquadFilterType } = {}) {
    if (!Sketch.noiseData) {
      Sketch.noiseData = new Float32Array(RATE);
      for (let i = 0; i < RATE; i++) Sketch.noiseData[i] = Math.random() * 2 - 1;
    }
    if (!this.noiseBuffer) {
      this.noiseBuffer = this.ctx.createBuffer(1, RATE, RATE);
      this.noiseBuffer.copyToChannel(Sketch.noiseData, 0);
    }
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + length);
    source.connect(filter).connect(this.envelope(at, length, peak, attack));
    source.start(at, (at * 0.37) % 0.5);
    source.stop(at + length);
  }

  /**
   * A knuckle on a table: hard wood's resonances, struck together and ringing briefly, the higher the
   * shorter. Steady pitches and almost no noise: a falling pitch or a noisy body sounds like a dart in cork.
   */
  knock(at: number, pitch = 1, peak = 1) {
    for (const [hz, level, length] of TABLE_MODES) this.tone(at, length, hz * pitch, level * peak * KNOCK_LEVEL, { attack: 0.0007 });
    this.noise(at, 0.006, 4200, 0.3 * peak * KNOCK_LEVEL, { q: 0.7, attack: 0.0005 });
  }

  /** A wooden piece set down on a wooden board: a dry, crisp clack. `snap`: how hard, bright the contact is */
  piece(at: number, pitch = 1, peak = 1, snap = 1) {
    for (const [hz, level, length] of PIECE_MODES) {
      const bright = hz > 1400 ? snap : 1;
      this.tone(at, length, hz * pitch, level * bright * peak * KNOCK_LEVEL, { attack: 0.0005 });
    }
    this.noise(at, 0.012, 2000 * pitch, 0.9 * snap * peak * KNOCK_LEVEL, { q: 0.9, attack: 0.0004 });
  }

  /** A pure tone that swells up from an octave below, stays, and fades out from `fade` to `end` (s) */
  swell(pitch: number, peak: number, rise: number, fade: number, end: number) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.frequency.setValueAtTime(pitch / 2, 0);
    osc.frequency.exponentialRampToValueAtTime(pitch, rise);
    gain.gain.setValueAtTime(0, 0);
    gain.gain.linearRampToValueAtTime(peak, rise);
    gain.gain.linearRampToValueAtTime(peak * 0.45, fade);
    gain.gain.linearRampToValueAtTime(0, end);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(0);
    osc.stop(end);
  }

  /** A soft round note, dying away with the time constant `decay` (s) */
  note(at: number, pitch: number, peak: number, decay: number) {
    for (const [harmonic, level] of [[1, 1], [2, 0.28], [3, 0.08]]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.frequency.value = pitch * harmonic;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(level * peak, at + 0.012);
      gain.gain.setTargetAtTime(0, at + 0.012, decay);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(at);
    }
  }

  /** A struck, ringing tone (steel or glass) with inharmonic partials */
  bell(at: number, length: number, pitch: number, peak: number) {
    this.tone(at, length, pitch, peak, { attack: 0.003 });
    this.tone(at, length * 0.6, pitch * 2.01, peak * 0.35, { attack: 0.002 });
    this.tone(at, length * 0.3, pitch * 3.9, peak * 0.15, { attack: 0.001 });
  }
}

interface Recipe {
  /** Seconds */
  length: number;
  peak: number;
  draw: (s: Sketch) => void;
}

// Their inner timings follow the animations: the slice's phases (SLICE_* in QuakeBoard, from the
// strike), the barrier's (from the move), the quake's wave (from the landing)
const RECIPES: Record<Cue, Recipe> = {
  move: { length: 0.11, peak: 0.4, draw: (s) => s.piece(0) },
  capture: {
    length: 0.15,
    peak: 0.4,
    draw: (s) => {
      // Wood against wood, sharp, and at once the piece on the square
      s.piece(0, 1.45, 0.9, 1.7);
      s.piece(0.024, 0.92, 0.75, 1);
    },
  },
  castle: {
    length: 0.14,
    peak: 0.4,
    draw: (s) => {
      s.piece(0, 0.96);
      s.piece(0.025, 1.08, 0.9);
    },
  },
  // A new game on the Play screen: two quick rising bells, brighter than the end's
  start: {
    length: 0.75,
    peak: 0.4,
    draw: (s) => {
      s.bell(0, 0.45, 659, 0.3);
      s.bell(0.1, 0.6, 988, 0.26);
    },
  },
  end: {
    length: 0.9,
    peak: 0.42,
    draw: (s) => {
      s.bell(0, 0.6, 392, 0.35);
      s.bell(0.14, 0.75, 587, 0.3);
    },
  },
  win: {
    length: 1.1,
    peak: 0.45,
    draw: (s) => [392, 494, 587, 784].forEach((pitch, i) => s.bell(i * 0.11, 0.7, pitch, 0.28)),
  },
  loss: {
    length: 1.1,
    peak: 0.42,
    draw: (s) => [392, 349, 294].forEach((pitch, i) => s.bell(i * 0.17, 0.7, pitch, 0.28)),
  },
  draw: {
    length: 0.8,
    peak: 0.4,
    draw: (s) => {
      s.bell(0, 0.45, 440, 0.3);
      s.bell(0.18, 0.6, 440, 0.24);
    },
  },
  brilliant: {
    length: 0.9,
    peak: 0.4,
    draw: (s) => [880, 1175, 1480, 1760].forEach((pitch, i) => s.bell(0.04 + i * 0.055, 0.6, pitch, 0.2)),
  },
  // Two rings: the second, higher, where the blade's stroke comes when the animation plays
  only: {
    length: 1,
    peak: 0.28,
    draw: (s) => {
      s.bell(0.04, 0.45, 1397, 0.3);
      s.bell(0.2, 0.8, 2350, 0.22);
    },
  },
  // Two falling notes, "uh-oh"
  blunder: {
    length: 1,
    peak: 0.32,
    draw: (s) => {
      s.note(0, 330, 0.8, 0.13);
      s.note(0.17, 247, 1, 0.18);
    },
  },
  quake: {
    length: 1.3,
    peak: 0.55,
    draw: (s) => {
      // A rumble that travels away, and the tiles clattering in its wave
      s.tone(0, 0.9, 88, 0.6, { to: 38, attack: 0.02 });
      s.noise(0, 1.25, 260, 0.5, { to: 70, type: 'lowpass', attack: 0.04 });
      for (let i = 0; i < 9; i++) s.knock(0.06 + i * 0.065, 0.62 + (i % 3) * 0.09, 0.3 * (1 - i / 10));
    },
  },
  slash: {
    length: 0.4,
    peak: 0.28,
    draw: (s) => {
      // The stroke (140 ms) and the sides parting; its ring is the move's own sound (only)
      s.noise(0, 0.2, 1200, 0.8, { to: 7500, q: 1.6, attack: 0.05 });
      s.noise(0.14, 0.22, 420, 0.4, { to: 160, q: 0.8, attack: 0.02 });
    },
  },
  barrier: {
    length: 1.22,
    peak: 0.14,
    draw: (s) => {
      // Up in 120 ms, a quiet even tone, gone while the badge moves to its corner (from 0.72 s). The
      // blunder's own notes (B, E) an octave down, so they sound together, and nothing that beats or hisses
      s.swell(123.5, 0.6, 0.14, 0.72, 1.2);
      s.swell(165, 0.8, 0.14, 0.72, 1.2);
      s.swell(247, 0.35, 0.16, 0.72, 1.2);
      s.swell(330, 0.15, 0.16, 0.72, 1.2);
    },
  },
  // The knight's impact, before the move (KnightImpact; times follow IMPACT_* in boardConfig.ts): the
  // eye's rising "kiiin", its small burst (0.26 s), the impact frame's hard hit with a ring for the red
  // cross (0.33, 0.4) and the shockwave's rush (0.66); the dash and the move's knock are their own
  impact: {
    length: 1.15,
    peak: 0.5,
    draw: (s) => {
      // The eye: two close high pitches beating, sliding up
      s.noise(0, 0.12, 2500, 0.15, { to: 8000, q: 1.2, attack: 0.05 });
      s.tone(0.02, 0.3, 2900, 0.14, { to: 3520, attack: 0.08 });
      s.tone(0.02, 0.3, 2915, 0.12, { to: 3537, attack: 0.08 });
      // The burst: a short pop
      s.noise(0.26, 0.16, 2600, 0.45, { to: 400, type: 'lowpass', attack: 0.003 });
      s.tone(0.26, 0.14, 220, 0.35, { to: 80, attack: 0.003 });
      // The impact frame: a heavy, dry hit, a crack on top, and the cross's ring
      s.tone(0.33, 0.5, 95, 1, { to: 34, attack: 0.002 });
      s.noise(0.33, 0.05, 3200, 0.7, { q: 0.8, attack: 0.001 });
      s.knock(0.33, 0.55, 1.4);
      s.bell(0.4, 0.45, 2637, 0.12);
      s.bell(0.42, 0.4, 3951, 0.07);
      // The shockwave: a rush rising and falling, with a low swell under it
      s.noise(0.66, 0.42, 300, 0.55, { to: 2600, q: 0.7, attack: 0.12 });
      s.tone(0.66, 0.4, 60, 0.4, { to: 40, attack: 0.06 });
    },
  },
  // The knight's dash after its impact (when depends on the move: impactLeadMs), a quick high swish
  dash: {
    length: 0.2,
    peak: 0.3,
    draw: (s) => s.noise(0, 0.18, 1800, 0.45, { to: 7000, q: 1.4, attack: 0.06 }),
  },
  // Already Dead: each character of the phrase stamped in (DEAD_CHAR_TIMES), a low, dry thud with a
  // dull drum's body
  stamp: {
    length: 0.3,
    peak: 0.2,
    draw: (s) => {
      s.tone(0, 0.26, 120, 1, { to: 62, attack: 0.002 });
      s.noise(0, 0.05, 900, 0.5, { to: 250, type: 'lowpass', attack: 0.001 });
      s.knock(0, 0.55, 0.8);
    },
  },
  // …and its cut (DEAD_STRIKE_AT; the stroke crosses the board in DEAD_STRIKE_MS = 0.17 s), an anime
  // sword cut made from scratch: air rising to a hiss as the blade goes, a hard "zuba" as it lands, the
  // blade's ring shimmering (pairs of close pitches beating), a deep blow, and a low tearing rumble while
  // the board's halves part (DEAD_SPLIT_AT)
  brush: {
    length: 1.4,
    peak: 0.6,
    draw: (s) => {
      // The swing: a rising whoosh, then a thin hiss on top
      s.noise(0, 0.19, 700, 0.55, { to: 5200, q: 1.3, attack: 0.14 });
      s.noise(0.08, 0.12, 5000, 0.3, { to: 9000, q: 2.5, attack: 0.07 });
      // The cut lands: a sharp crack and a short, torn body
      s.noise(0.17, 0.035, 6000, 1, { q: 0.5, attack: 0.0008 });
      s.noise(0.17, 0.16, 3200, 0.75, { to: 260, type: 'lowpass', attack: 0.001 });
      s.tone(0.17, 0.14, 190, 0.6, { to: 60, attack: 0.001 });
      // The blade's ring: high, metallic, shimmering as close pitches beat, the highest dying first
      for (const [pitch, beat, length, peak] of [
        [2960, 7, 1.1, 0.16],
        [4410, 9, 0.8, 0.12],
        [5930, 11, 0.55, 0.09],
        [7480, 13, 0.35, 0.06],
      ]) {
        s.tone(0.175, length, pitch, peak, { attack: 0.002 });
        s.tone(0.175, length, pitch + beat, peak * 0.8, { attack: 0.002 });
      }
      // The blow, and the board torn apart
      s.tone(0.17, 0.75, 72, 0.9, { to: 30, attack: 0.002 });
      s.noise(0.2, 0.7, 520, 0.4, { to: 110, type: 'lowpass', attack: 0.04 });
    },
  },
  // Already Dead's voices are recordings (HITS); without them, silence
  deadVoice: { length: 0.05, peak: 0, draw: () => {} },
  // ...and the opponent's cry, なにっ？！
  nani: { length: 0.05, peak: 0, draw: () => {} },
};

/** One recorded hit. `rate`: higher and shorter above 1 */
interface Hit {
  wav: string;
  at: number;
  rate: number;
  level: number;
}

/**
 * The sounds made of recorded hits (src/assets/sound/, sources and licenses in its README), instead of
 * their recipe. WAV, as every Safari decodes it and it starts exactly where the file does (MP3 and AAC
 * add silence).
 */
const HITS: Partial<Record<Cue, Hit[]>> = {
  move: [{ wav: MOVE_WAV, at: 0, rate: 1, level: 0.44 }],
  // One crisper, brighter crack: the move a bit higher, its octave on top for the snap, and a light
  // touch after it, as the taken piece is pushed aside
  capture: [
    { wav: MOVE_WAV, at: 0, rate: 1.12, level: 0.27 },
    { wav: MOVE_WAV, at: 0, rate: 2.1, level: 0.3 },
    { wav: MOVE_WAV, at: 0.03, rate: 1.6, level: 0.11 },
  ],
  // Fetched only for the version that plays them
  ...(DEAD_SPOKEN && {
    // お前はもう死んでいる, said as its characters are stamped in (DEAD_VOICE_MORAS)
    deadVoice: [{ wav: DEAD_VOICE_WAV, at: 0, rate: 1, level: 0.62 }],
    // なにっ？！, the opponent's cry after it (NANI_VOICE_AT)
    nani: [{ wav: NANI_WAV, at: 0, rate: 1, level: 0.62 }],
  }),
  // Two pieces almost at once
  castle: [
    { wav: MOVE_WAV, at: 0, rate: 0.98, level: 0.44 },
    { wav: MOVE_WAV, at: 0.025, rate: 1.06, level: 0.39 },
  ],
};

const recordings = new Map<string, Promise<AudioBuffer>>();
async function load(wav: string): Promise<AudioBuffer> {
  const response = await fetch(wav);
  if (!response.ok) throw new Error(`${wav}: ${response.status}`);
  return new OfflineAudioContext(1, 1, RATE).decodeAudioData(await response.arrayBuffer());
}
function recording(wav: string) {
  let buffer = recordings.get(wav);
  if (!buffer) recordings.set(wav, (buffer = load(wav)));
  return buffer;
}

async function drawHits(hits: Hit[]): Promise<AudioBuffer> {
  const buffers = await Promise.all(hits.map(({ wav }) => recording(wav)));
  const length = Math.max(...hits.map(({ at, rate }, i) => at + buffers[i].duration / rate));
  const ctx = new OfflineAudioContext(1, Math.ceil(length * RATE), RATE);
  hits.forEach(({ at, rate, level }, i) => {
    const source = ctx.createBufferSource();
    source.buffer = buffers[i];
    source.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = level;
    source.connect(gain).connect(ctx.destination);
    source.start(at);
  });
  return ctx.startRendering();
}

async function drawRecipe(cue: Cue): Promise<AudioBuffer> {
  const { length, draw } = RECIPES[cue];
  const ctx = new OfflineAudioContext(1, Math.ceil(length * RATE), RATE);
  draw(new Sketch(ctx));
  return ctx.startRendering();
}

/** Brings a sound made in code to its peak level and fades its edges */
function finish(buffer: AudioBuffer, peak: number): AudioBuffer {
  const data = buffer.getChannelData(0);
  let max = 0;
  for (let i = 0; i < data.length; i++) max = Math.max(max, Math.abs(data[i]));
  const scale = max > 0 ? peak / max : 0;
  const edge = Math.min(Math.round(0.01 * RATE), data.length); // the last 10 ms, no click
  for (let i = 0; i < data.length; i++) data[i] *= scale * Math.min(1, (data.length - 1 - i) / edge, (i + 1) / 16);
  return buffer;
}

export async function renderCue(cue: Cue): Promise<AudioBuffer> {
  const hits = HITS[cue];
  const drawn = async () => finish(await drawRecipe(cue), RECIPES[cue].peak);
  // Recordings play as they are, at the level set in HITS. Without its recording (offline, not found) a
  // sound falls back to its recipe
  const buffer = hits ? await drawHits(hits).catch(drawn) : await drawn();
  // Named, for the E2E tests
  return Object.assign(buffer, { cue });
}
