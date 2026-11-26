import { OpeningInfo } from './types';

/** Words that end an opening family name ("Sicilian Defense", "King's Gambit") */
const FAMILY_ENDINGS = new Set(['Defense', 'Defence', 'Game', 'Opening', 'Gambit', 'Attack', 'System']);

/**
 * Family of an opening name: the part before ":" (Lichess style), otherwise the words up to the
 * first family-ending word (Chess.com names have no ":"), otherwise the first three words
 */
export function openingFamily(name: string): string {
  const colon = name.indexOf(':');
  if (colon > 0) return name.slice(0, colon).trim();
  const words = name.split(/\s+/);
  const end = words.findIndex((word) => FAMILY_ENDINGS.has(word));
  return words.slice(0, end >= 0 ? end + 1 : 3).join(' ');
}

/** Opening from a name and ECO code, with its family */
export function openingInfo(name: string | undefined, eco: string | undefined): OpeningInfo | undefined {
  if (!name && !eco) return undefined;
  return { eco, name, family: name ? openingFamily(name) : eco };
}

/** Value of a PGN header, e.g. pgnHeader(pgn, 'ECO') */
export function pgnHeader(pgn: string, name: string): string | undefined {
  return pgn.match(new RegExp(String.raw`\[${name}\s+"([^"]*)"\]`))?.[1];
}
