import { describe, expect, it } from 'vitest';
import { openingCatalog, openingFamily, searchCatalog } from './book';
import { NAMES, TABLES } from './bookData';
import { parseNames, translateName } from './names';

const names = parseNames(NAMES);
const catalog = openingCatalog(TABLES);
const ru = (name: string) => translateName(names, name, 'ru');
const zh = (name: string) => translateName(names, name, 'zh');

describe('names.tsv', () => {
  it('has each part once, with both translations', () => {
    const rows = NAMES.trim().split('\n').slice(1).map((line) => line.trimEnd().split('\t'));
    expect(rows.filter((row) => row.length !== 3 || row.some((cell) => !cell || cell !== cell.trim()))).toEqual([]);
    expect(names.size).toBe(rows.length);
    for (const [en, { ru, zh }] of names) {
      expect(ru, en).toMatch(/[а-яё]/i);
      expect(zh, en).toMatch(/[\u4e00-\u9fff]|b3/);
    }
  });

  it('translates every opening, and every variation the tables name more than once', () => {
    expect(catalog.map((family) => family.name).filter((name) => !names.has(name))).toEqual([]);
    const count = new Map<string, number>();
    for (const line of TABLES.flatMap((table) => table.trim().split('\n').slice(1))) {
      const name = line.split('\t')[1];
      const variations = name.slice(openingFamily(name).length).replace(/^:\s*/, '');
      for (const part of variations.split(', ').filter(Boolean)) count.set(part, (count.get(part) ?? 0) + 1);
    }
    expect([...count].filter(([part, n]) => n > 1 && !names.has(part))).toEqual([]);
  });
});

describe('translateName', () => {
  it('translates a name by its parts', () => {
    const name = 'Sicilian Defense: Najdorf Variation, English Attack';
    expect(ru(name)).toBe('Сицилианская защита: вариант Найдорфа, английская атака');
    expect(zh(name)).toBe('西西里防御：纳依道夫变例，英格兰进攻');
    expect(translateName(names, name, 'en')).toBe(name);
  });

  it('takes variations without their opening, and an opening with a comma in its name', () => {
    expect(ru('Najdorf Variation')).toBe('Вариант Найдорфа');
    expect(ru('London System, with Bd3')).toBe('Лондонская система с Bd3');
  });

  it('leaves what it has no translation for in English', () => {
    expect(ru('Sicilian Defense: No Such Variation')).toBe('Сицилианская защита: No Such Variation');
    expect(ru('B90')).toBe('B90');
  });
});

describe('search in the site language', () => {
  it('finds an opening by its translation and by the English name', () => {
    for (const query of ['найдорф', 'сицилианская найдорфа', 'najdorf'])
      expect(searchCatalog(catalog, query, ru)[0].name).toBe('Sicilian Defense: Najdorf Variation');
    expect(searchCatalog(catalog, '纳依道夫', zh)[0].name).toBe('Sicilian Defense: Najdorf Variation');
    // й and ё typed without their marks
    expect(searchCatalog(catalog, 'дебют берда', ru)[0].name).toBe('Bird Opening');
  });
});
