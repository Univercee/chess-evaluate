import { describe, it, expect } from 'vitest';
import { contrastRatio, parseHex } from './contrast';

describe('parseHex', () => {
  it('reads short and long forms', () => {
    expect(parseHex('#fff')).toEqual([255, 255, 255]);
    expect(parseHex(' #0b0f17 ')).toEqual([11, 15, 23]);
  });

  it('refuses other formats', () => {
    expect(parseHex('rgb(0, 0, 0)')).toBeNull();
    expect(parseHex('#12345')).toBeNull();
  });
});

describe('contrastRatio', () => {
  it('is 21 for black on white, in either order', () => {
    expect(contrastRatio('#000', '#fff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#fff', '#000')).toBeCloseTo(21, 5);
  });

  it('is 1 for a color on itself', () => {
    expect(contrastRatio('#1a5f91', '#1a5f91')).toBe(1);
  });

  it('matches the ratios index.css states for the brand pairs', () => {
    // paper on ink 15.6:1, gray-500 on gray-800 ≥4.7:1, paper on steel-blue 5.5:1
    expect(contrastRatio('#eee7d7', '#0b0f17')).toBeCloseTo(15.6, 1);
    expect(contrastRatio('#7a8496', '#121826')!).toBeGreaterThanOrEqual(4.7);
    expect(contrastRatio('#eee7d7', '#1a5f91')).toBeCloseTo(5.5, 1);
  });

  it('is null for a color it cannot read', () => {
    expect(contrastRatio('red', '#fff')).toBeNull();
  });
});
