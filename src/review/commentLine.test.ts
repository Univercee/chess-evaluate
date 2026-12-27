import { describe, expect, it } from 'vitest';
import { buildLine } from '../gameLine';
import { advance, goToStep, isAtEnd, LinePlayback, playableLines, playbackDelay, startPlayback, stepBack, stepForward, togglePlaying } from './commentLine';

const { fens } = buildLine(['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6']);

describe('playableLines', () => {
  it('keeps the lines legal from the game position they start at', () => {
    const mate = { ply: 6, moves: ['Qxf7#'] };
    const better = { ply: 5, moves: ['g6', 'Qf3'] };
    expect(playableLines([mate, better], fens)).toEqual([mate, better]);
  });

  it('leaves out an illegal line, an empty one, one past the game, and takes a server without lines', () => {
    expect(playableLines([{ ply: 5, moves: ['Qxf7#'] }, { ply: 6, moves: [] }, { ply: 9, moves: ['e4'] }], fens)).toEqual([]);
    expect(playableLines(undefined, fens)).toEqual([]);
  });
});

describe('playback', () => {
  const lines = [{ ply: 5, moves: ['g6', 'Qf3'] }, { ply: 6, moves: ['Qxf7#'] }];
  const start = startPlayback(lines)!;
  const at = (p: LinePlayback) => `${p.line}:${p.step}${p.playing ? '' : ' paused'}`;

  it('plays every line move by move, in order, and pauses on the last position', () => {
    const seen = [at(start)];
    let p = start;
    while (p.playing) {
      expect(playbackDelay(p)).toBeGreaterThan(0);
      p = advance(p);
      seen.push(at(p));
    }
    expect(seen).toEqual(['0:0', '0:1', '0:2', '1:0', '1:1 paused']);
    expect(isAtEnd(p)).toBe(true);
    expect(startPlayback([])).toBeNull();
  });

  it('steps by hand through the lines both ways, paused, and back out to the game', () => {
    const seen: string[] = [];
    let p = start;
    for (let i = 0; i < 5; i++) seen.push(at((p = stepForward(p))));
    expect(seen).toEqual(['0:1 paused', '0:2 paused', '1:0 paused', '1:1 paused', '1:1 paused']);
    const back: string[] = [];
    for (let q: LinePlayback | null = stepBack(p); q; q = stepBack(q)) back.push(at(q));
    expect(back).toEqual(['1:0 paused', '0:2 paused', '0:1 paused', '0:0 paused']);
    expect(at(goToStep(start, 2))).toBe('0:2 paused');
    expect(at(goToStep(start, 9))).toBe('0:2 paused');
  });

  it('pauses, goes on from there, and starts over from the end', () => {
    const paused = togglePlaying(advance(start));
    expect(at(paused)).toBe('0:1 paused');
    expect(at(togglePlaying(paused))).toBe('0:1');
    expect(at(togglePlaying({ lines, line: 1, step: 1, playing: false }))).toBe('0:0');
  });
});
