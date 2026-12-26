import { describe, expect, it } from 'vitest';
import I18N from '../i18n.ts?raw';
import type { TranslationKey } from '../i18n';
import type { MoveFacts } from './moveFacts';
import { formatLine, tacticText } from './tacticText';
import { startInfo } from '../startPosition';

// The real Russian strings (the language that declines piece names), read off the source: i18n.ts
// itself reads the browser's location when imported
const RU_BLOCK = I18N.slice(I18N.indexOf('const ru:'), I18N.indexOf('const zh:'));
const RU = new Map([...RU_BLOCK.matchAll(/^ {2}'([^']+)': '((?:[^'\\]|\\.)*)',$/gm)].map((m) => [m[1], m[2].replace(/\\'/g, "'")]));
const ru = (key: TranslationKey) => RU.get(key) ?? `<${key}>`;
const START = startInfo();
const text = (moveClass: Parameters<typeof tacticText>[0]['moveClass'], facts: MoveFacts | null, extra = {}) =>
  tacticText({ moveClass, facts, start: START, ...extra }, ru, 'ru-RU');

describe('tacticText', () => {
  it('explains an error by the tactic it allows and the one it missed, a miss the missed one first', () => {
    const facts: MoveFacts = {
      allows: { motif: { kind: 'hanging', piece: 'p', square: 'e4' }, line: ['Qxe4+'], firstPly: 5 },
      missed: { motif: { kind: 'hanging', piece: 'q', square: 'h4' }, line: ['Nxh4'], firstPly: 4 },
    };
    expect(text('miss', facts, { bestSan: 'Nxh4' })).toBe('Можно было забрать ферзя на h4: 3.Nxh4. Пешка на e4 остаётся без защиты: 3...Qxe4+.');
    expect(text('mistake', facts, { bestSan: 'Nxh4' })).toBe('Пешка на e4 остаётся без защиты: 3...Qxe4+. Можно было забрать ферзя на h4: 3.Nxh4.');
  });

  it('names the motifs with the pieces in the right case', () => {
    const fork: MoveFacts = { allows: { motif: { kind: 'fork', attacker: 'n', targets: ['k', 'r'] }, line: ['Nc2+', 'Kd1', 'Nxa1'], firstPly: 9 } };
    expect(text('blunder', fork)).toBe('Позволяет вилку: 5...Nc2+ нападает на короля и ладью.');
    const pin: MoveFacts = { missed: { motif: { kind: 'pin', front: 'n', back: 'k' }, line: ['Bb5'], firstPly: 6 } };
    expect(text('mistake', pin, { bestSan: 'Bb5' })).toBe('Ход Bb5 связывал коня с королём.');
    const mate: MoveFacts = { allows: { motif: { kind: 'mate', moves: 2 }, line: ['Bxf7+', 'Ke7', 'Nd5#'], firstPly: 10 } };
    expect(text('blunder', mate)).toBe('Позволяет мат в 2 хода: 6.Bxf7+ Ke7 7.Nd5#.');
    const check: MoveFacts = { gets: { motif: { kind: 'discovered', piece: 'b', target: 'k', check: true }, line: ['Ne6+'], firstPly: 0 } };
    expect(text('best', check)).toBe('Вскрытый шах: 1.Ne6+.');
  });

  it('says an error ignored a threat when the tactic was there before it', () => {
    const queen: MoveFacts = { allows: { motif: { kind: 'hanging', piece: 'q', square: 'd4' }, line: ['Nxd4'], firstPly: 7 }, threat: true };
    expect(text('blunder', queen)).toBe('Не убирает из-под удара ферзя на d4: 4...Nxd4.');
    const mate: MoveFacts = { allows: { motif: { kind: 'mate', moves: 1 }, line: ['Qxf7#'], firstPly: 6 }, threat: true };
    expect(text('blunder', mate)).toBe('Не замечает угрозу мата в 1 ход: 4.Qxf7#.');
    const pawn: MoveFacts = { allows: { motif: { kind: 'underdefended', piece: 'p', square: 'd4' }, line: ['Nxd4', 'Nxd4', 'Bxd4'], firstPly: 25 }, threat: true };
    expect(text('blunder', pawn)).toBe('Оставляет пешку на d4 без достаточной защиты: 13...Nxd4 14.Nxd4 Bxd4.');
    const knight: MoveFacts = { missed: { motif: { kind: 'material', piece: 'n', square: 'd4' }, line: ['Bd7', 'Bd5', 'exd4'], firstPly: 41 } };
    expect(text('blunder', knight, { bestSan: 'Bd7' })).toBe('Ход Bd7 выигрывал коня: 21...Bd7 22.Bd5 exd4.');
  });

  it('says nothing when no tactic explains a move, nor for a checkmating one', () => {
    for (const moveClass of ['blunder', 'mistake', 'miss', 'brilliant', 'inaccuracy', 'best', 'book'] as const) expect(text(moveClass, null)).toBe('');
    expect(text('only', { checkmate: true })).toBe('');
  });

  it('shows a motif made later in the line with the moves leading to it, and a declined sacrifice', () => {
    const later: MoveFacts = { allows: { motif: { kind: 'fork', attacker: 'n', targets: ['k', 'q'] }, line: ['Bxf2+', 'Kxf2', 'Ng4+', 'Ke2', 'Nxh6'], firstPly: 19, at: 2 } };
    expect(text('blunder', later)).toBe('Позволяет вилку: 10...Bxf2+ 11.Kxf2 Ng4+ нападает на короля и ферзя.');
    const sacrifice: MoveFacts = { allows: { motif: { kind: 'fork', attacker: 'n', targets: ['k', 'q'] }, line: ['Bxf2+', 'Kxf2', 'Ng4+'], firstPly: 19, at: 2, sacrifice: 'b' } };
    expect(text('blunder', sacrifice)).toBe('Позволяет жертву слона 10...Bxf2+: после 11.Kxf2 вилка 11...Ng4+ — нападение на короля и ферзя.');
  });

  it('numbers a line from where it starts, skipping the middle of a long one', () => {
    expect(formatLine({ line: ['Nxd4', 'exd4', 'O-O', 'Nf6', 'e5', 'Ne4'], firstPly: 6 }, START)).toBe('4.Nxd4 exd4 … 6...Ne4');
  });
});
