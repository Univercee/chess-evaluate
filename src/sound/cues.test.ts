import { DEAD_SPOKEN } from '../fx/dead';
import { describe, expect, it } from 'vitest';
import { EFFECT_META } from '../fx/packs';
import { classCue, CUES, endCue, moveCue, stepSound } from './cues';

describe('moveCue', () => {
  it('castling, a capture or a plain move; checks and promotions add nothing', () => {
    expect(moveCue([])).toBe('move');
    expect(moveCue(['capture'])).toBe('capture');
    expect(moveCue(['capture', 'enPassant'])).toBe('capture');
    expect(moveCue(['castle'])).toBe('castle');
    expect(moveCue(['castle', 'check'])).toBe('castle');
    expect(moveCue(['capture', 'mate'])).toBe('capture');
    expect(moveCue(['capture', 'promotion', 'check'])).toBe('capture');
    expect(moveCue(['promotion'])).toBe('move');
    expect(moveCue(['check'])).toBe('move');
  });
});

describe('endCue', () => {
  it('won or lost for a player, otherwise just over', () => {
    expect(endCue({ winner: 'w', termination: 'checkmate' }, 'w')).toBe('win');
    expect(endCue({ winner: 'w', termination: 'timeout' }, 'b')).toBe('loss');
    expect(endCue({ winner: 'b', termination: 'resignation' })).toBe('end');
    expect(endCue({ winner: null, termination: 'stalemate' }, 'w')).toBe('draw');
  });
});

describe('stepSound', () => {
  const at = (ply: number, game: string | null = '1', fen = `fen ${ply}`) => ({ game, ply, fen });

  it('a step forward is the move itself', () => {
    expect(stepSound(at(3), at(4), ['capture'])).toEqual({ cue: 'capture', volume: 1, forward: true });
  });

  it('a step back, a jump and another move at the same ply are a quiet knock', () => {
    for (const [a, b] of [[at(4), at(3)], [at(1), at(9)], [at(9), at(0)], [at(4), at(4, '1', 'other')]]) {
      const sound = stepSound(a, b, ['capture', 'mate']);
      expect(sound?.cue).toBe('move');
      expect(sound?.volume).toBeLessThan(1);
      expect(sound?.forward).toBe(false);
    }
  });

  it('silent: the first showing, the same position, another game, no game', () => {
    expect(stepSound(null, at(1), [])).toBeNull();
    expect(stepSound(at(4), at(4), ['capture'])).toBeNull();
    expect(stepSound(at(0), at(1, '2'), [])).toBeNull();
    expect(stepSound(at(0), at(0, null), [])).toBeNull();
    expect(stepSound(at(0, null), at(1, null), [])).toBeNull();
  });
});

describe('classCue', () => {
  it('special moves have their sound, the others none', () => {
    for (const special of ['brilliant', 'only', 'blunder'] as const) expect(classCue(special, 'full')).toBe(special);
    for (const other of ['best', 'good', 'inaccuracy', 'mistake', 'miss', 'forced'] as const) expect(classCue(other, 'full')).toBeNull();
    expect(classCue(null, 'full')).toBeNull();
  });

  it('silent on a step back, a jump or quick steps', () => {
    expect(classCue('brilliant', 'light')).toBeNull();
  });
});

describe('sounds of animations', () => {
  it('are known cues of big effects, and start while their animation runs', () => {
    const sounds = Object.values(EFFECT_META).flatMap((effect) => (effect.sounds ?? []).map((s) => ({ ...s, effect })));
    expect([...new Set(sounds.map((s) => s.cue))].sort()).toEqual(
      ['barrier', 'brush', 'dash', 'impact', 'quake', 'slash', ...(DEAD_SPOKEN ? ['deadVoice', 'nani', 'stamp'] : [])].sort()
    );
    for (const { cue, atMs, effect } of sounds) {
      expect(CUES).toContain(cue);
      expect(atMs).toBeLessThan(effect.durationMs!);
      // Light intensity, animations off and reduced motion drop big effects, and the sound with them
      expect(effect.weight).toBe('major');
    }
  });
});
