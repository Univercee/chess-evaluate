import { describe, it, expect } from 'vitest';
import { supportUrl } from './support';

const boosty = 'https://boosty.to/checkblade';
const patreon = 'https://www.patreon.com/checkblade';

describe('supportUrl', () => {
  it('sends Russian to Boosty and the other languages to Patreon', () => {
    expect(supportUrl('ru', { boosty, patreon })).toBe(boosty);
    expect(supportUrl('en', { boosty, patreon })).toBe(patreon);
    expect(supportUrl('zh', { boosty, patreon })).toBe(patreon);
  });

  it('falls back to the other platform when one is not set', () => {
    expect(supportUrl('ru', { boosty: '', patreon })).toBe(patreon);
    expect(supportUrl('en', { boosty, patreon: '' })).toBe(boosty);
  });

  it('gives no link when neither is set or there is no config', () => {
    expect(supportUrl('ru', { boosty: '', patreon: '' })).toBeNull();
    expect(supportUrl('en', undefined)).toBeNull();
  });
});
