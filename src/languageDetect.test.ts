import { describe, expect, it } from 'vitest';
import { languageFromBrowser } from './languageDetect';

describe('languageFromBrowser', () => {
  it('takes the most preferred language the site has', () => {
    expect(languageFromBrowser(['ru-RU', 'en-US'])).toBe('ru');
    expect(languageFromBrowser(['en-GB', 'ru'])).toBe('en');
    expect(languageFromBrowser(['zh-Hant-TW'])).toBe('zh');
    expect(languageFromBrowser(['zh_CN'])).toBe('zh');
  });

  it('skips languages the site lacks', () => {
    expect(languageFromBrowser(['de-DE', 'en-US'])).toBe('en');
    expect(languageFromBrowser(['uk-UA', 'ru-RU', 'en'])).toBe('ru');
  });

  it('falls back to Russian', () => {
    expect(languageFromBrowser(['de-DE', 'fr'])).toBe('ru');
    expect(languageFromBrowser([])).toBe('ru');
    expect(languageFromBrowser([''])).toBe('ru');
  });
});
