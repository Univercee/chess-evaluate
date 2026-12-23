import { describe, it, expect } from 'vitest';
import { goodLines } from './goodLines';
import type { PrincipalVariation, StockfishScore } from './hooks/useStockfish';

const line = (multipv: number, score: StockfishScore): PrincipalVariation => ({
  multipv,
  depth: 20,
  score,
  moves: ['e2e4'],
});
const cp = (value: number): StockfishScore => ({ type: 'cp', value });
const mate = (value: number): StockfishScore => ({ type: 'mate', value });
const ranks = (lines: PrincipalVariation[]) => goodLines(lines).map((l) => l.multipv);

describe('goodLines', () => {
  it('keeps the lines that lose less than 10 win-% against the best', () => {
    // +0.30 → 52.8%, +0.10 → 50.9%, -0.50 → 45.4% (7.4 less), -1.00 → 40.9% (11.9 less)
    expect(ranks([line(1, cp(30)), line(2, cp(10)), line(3, cp(-50))])).toEqual([1, 2, 3]);
    expect(ranks([line(1, cp(30)), line(2, cp(10)), line(3, cp(-100))])).toEqual([1, 2]);
  });

  it('keeps the best line alone when the others are mistakes', () => {
    expect(ranks([line(1, cp(500)), line(2, cp(0)), line(3, cp(-200))])).toEqual([1]);
  });

  it('shows only mating lines when there is a mate', () => {
    expect(ranks([line(1, mate(2)), line(2, cp(900)), line(3, mate(5))])).toEqual([1, 3]);
  });

  it('keeps the best line alone when even it gets mated', () => {
    expect(ranks([line(1, mate(-5)), line(2, mate(-3)), line(3, mate(-2))])).toEqual([1]);
    expect(ranks([line(1, mate(-1)), line(2, mate(-1))])).toEqual([1]);
  });

  it('keeps a lost position\'s lines that hold as well as the best', () => {
    expect(ranks([line(1, cp(-600)), line(2, cp(-700)), line(3, mate(-4))])).toEqual([1, 2, 3]);
  });

  it('returns no lines for none', () => {
    expect(goodLines([])).toEqual([]);
  });
});
