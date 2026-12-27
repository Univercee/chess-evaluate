import { describe, expect, it } from 'vitest';
import I18N from '../i18n.ts?raw';
import type { MoveReactions } from './api';
import { POKE_LINES, POKE_PUDDLE_LINES, POKE_RAGE_LINES, knownReaction, pokeLine, shownReaction, type MascotReaction } from './mascot';

const reactions: MoveReactions = {
  w: { plain: { frame: 'elation', line: 'mascot.rival.blunder.level.1' }, puddle: { frame: 'elation', line: 'mascot.rival.blunder.level.1' } },
  b: { plain: { frame: 'sadness', line: 'mascot.player.quiet.level.1' }, puddle: { frame: 'despair', line: 'mascot.puddle.player.quiet.mockery.1' } },
};
const review = { total: 3, isRunning: false, reactions: [reactions, reactions] };

describe('shownReaction', () => {
  it('waits for a game and its review, and greets its start', () => {
    expect(shownReaction({ review, moves: [], currentMoveIndex: 0, side: 'b' })).toEqual({ frame: 'idle', line: 'mascot.position' });
    expect(shownReaction({ review: { ...review, total: 0 }, moves: ['e4'], currentMoveIndex: 1, side: 'b' }).line).toBe('mascot.idle');
    expect(shownReaction({ review: { ...review, isRunning: true }, moves: ['e4', 'e5'], currentMoveIndex: 0, side: 'b' }).line).toBe('mascot.reviewing');
    expect(shownReaction({ review, moves: ['e4', 'e5'], currentMoveIndex: 0, side: 'b' }).line).toBe('mascot.start');
  });

  it("shows the server's reaction for the player's side, standing or lying, and none before it", () => {
    expect(shownReaction({ review, moves: ['e4', 'e5'], currentMoveIndex: 1, side: 'w' }).frame).toBe('elation');
    expect(shownReaction({ review, moves: ['e4', 'e5'], currentMoveIndex: 1, side: 'b' }).frame).toBe('sadness');
    expect(shownReaction({ review, moves: ['e4', 'e5'], currentMoveIndex: 1, side: 'b', puddle: true }).frame).toBe('despair');
    expect(shownReaction({ review: { ...review, isRunning: true, reactions: [] }, moves: ['e4', 'e5'], currentMoveIndex: 1, side: 'b' })).toEqual({ frame: 'idle' });
  });

  it('leaves out a line this build has no text for', () => {
    const hasLine = (key: string) => key !== 'mascot.player.quiet.level.1';
    expect(shownReaction({ review, moves: ['e4', 'e5'], currentMoveIndex: 1, side: 'b', hasLine })).toEqual({ frame: 'sadness' });
    expect(shownReaction({ review, moves: ['e4', 'e5'], currentMoveIndex: 1, side: 'w', hasLine }).line).toBe('mascot.rival.blunder.level.1');
  });
});

describe('knownReaction', () => {
  it('turns a frame this build does not draw into idle', () => {
    const newer = { frame: 'glee', line: 'mascot.start' } as unknown as MascotReaction;
    expect(knownReaction(newer)).toEqual({ frame: 'idle', line: 'mascot.start' });
    expect(knownReaction({ frame: 'toString', line: 'mascot.start' } as unknown as MascotReaction).frame).toBe('idle');
    expect(knownReaction({ frame: 'rage' })).toEqual({ frame: 'rage' });
  });
});

describe('pokeLine', () => {
  it('cycles through the angry lines, the furious ones for a poke too many, and the puddle ones', () => {
    expect(POKE_LINES.map((_, n) => pokeLine(n, 'anger'))).toEqual(POKE_LINES);
    expect(pokeLine(POKE_LINES.length, 'anger')).toBe(POKE_LINES[0]);
    expect(pokeLine(5, 'rage')).toBe(POKE_RAGE_LINES[5 % POKE_RAGE_LINES.length]);
    expect(POKE_PUDDLE_LINES.map((_, n) => pokeLine(n, 'puddle'))).toEqual(POKE_PUDDLE_LINES);
    const all = [...POKE_LINES, ...POKE_RAGE_LINES, ...POKE_PUDDLE_LINES];
    expect(new Set(all).size).toBe(all.length);
    // in all three languages
    for (const line of all) expect(I18N.split(`'${line}':`).length - 1, line).toBe(3);
  });
});
