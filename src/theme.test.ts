import { describe, it, expect } from 'vitest';
import { parseThemeChoice, resolveTheme } from './theme';

describe('parseThemeChoice', () => {
  it('reads a saved dark or light choice', () => {
    expect(parseThemeChoice('"dark"')).toBe('dark');
    expect(parseThemeChoice('"light"')).toBe('light');
  });

  it('falls back to the system for nothing saved or anything else', () => {
    expect(parseThemeChoice(null)).toBe('system');
    expect(parseThemeChoice('"blue"')).toBe('system');
    expect(parseThemeChoice('light')).toBe('system');
  });
});

describe('resolveTheme', () => {
  it('follows the device while the choice is the system', () => {
    expect(resolveTheme('system', true)).toBe('light');
    expect(resolveTheme('system', false)).toBe('dark');
  });

  it('keeps a chosen theme whatever the device asks', () => {
    expect(resolveTheme('dark', true)).toBe('dark');
    expect(resolveTheme('light', false)).toBe('light');
  });
});
