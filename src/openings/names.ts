import type { Language } from '../i18n';

/**
 * Opening names in the site's languages. The tables' names are English ("Sicilian Defense: Najdorf
 * Variation, English Attack"); data/names.tsv translates their parts: every opening (before the ":") and
 * the variations that come up more than once. The rare ones have no settled translation and stay English.
 * Everything that compares or groups openings uses the English name; only what is shown is translated.
 */

/** English part of a name → its translations (Russian in lower case, to stand inside a name) */
export type OpeningNames = Map<string, { ru: string; zh: string }>;

export function parseNames(table: string): OpeningNames {
  const names: OpeningNames = new Map();
  for (const line of table.split('\n').slice(1)) {
    const [en, ru, zh] = line.trimEnd().split('\t');
    if (en && ru && zh) names.set(en, { ru, zh });
  }
  return names;
}

/** A table's name, or its part after the ":", in a language; what has no translation stays as it is */
export function translateName(names: OpeningNames, name: string, language: Language): string {
  if (language === 'en') return name;
  const part = (text: string) => names.get(text)?.[language] ?? text;
  // An opening's own name may have a comma ("London System, with Bd3"), so it is looked up whole first
  const parts = (text: string) =>
    names.has(text) ? part(text) : text.split(', ').map(part).join(language === 'zh' ? '，' : ', ');
  const translated = name.split(': ').map(parts).join(language === 'zh' ? '：' : ': ');
  return translated.charAt(0).toUpperCase() + translated.slice(1);
}

let loaded: OpeningNames = new Map();

/** Called when the tables have loaded (book.ts), so wherever an opening was found its name is known */
export function setOpeningNames(table: string) {
  loaded = parseNames(table);
}

/** translateName with the site's translations */
export const openingName = (name: string, language: Language) => translateName(loaded, name, language);
