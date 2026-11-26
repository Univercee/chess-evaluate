import { OpeningInfo } from '../importers/types';

/**
 * Opening detection from a game's moves with the lichess-org/chess-openings tables (CC0, see
 * data/README.md). A game's opening is the deepest named table line it reaches.
 *
 * Lines are matched by the set of moves each side has played rather than by their order, so a
 * transposition (1.e4 g6 2.d4 d6 3.Nc3 Nf6 reaching the Pirc) is still recognized. That stands in for
 * comparing positions: replaying every game with chess.js costs about 1.5 ms per game, too slow for
 * thousands of games, while sorting a few SAN strings is nearly free. Two different positions with
 * the same moves per side are practically nonexistent in opening lines.
 */

export interface OpeningBook {
  /** Key of the moves so far (see movesKey) → opening */
  lines: Map<string, OpeningInfo>;
  /** Longest line, in plies: no need to read a game further */
  maxPlies: number;
}

/** "Nxe5+" → "Nxe5": check marks and annotations differ between sources */
const normalizeSan = (san: string) => san.replace(/[+#!?]+$/, '');

/** SAN moves of a PGN or a table line: drops headers, comments, variations, NAGs, numbers, result */
export function sanMoves(pgn: string, limit = Infinity): string[] {
  const movetext = pgn
    .replace(/^\s*(\[[^\]]*\]\s*)+/, '')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/;[^\n]*/g, ' ');
  const moves: string[] = [];
  for (const token of movetext.split(/\s+/)) {
    if (moves.length >= limit) break;
    if (!token || /^\d+\.+$/.test(token) || /^\$\d+$/.test(token) || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(token)) continue;
    // "1.e4" written without a space
    const move = token.replace(/^\d+\.+/, '');
    if (move) moves.push(normalizeSan(move));
  }
  return moves;
}

/** Order-independent key of a move sequence: each side's moves, sorted */
function movesKey(moves: string[]): string {
  const white = moves.filter((_, i) => i % 2 === 0).sort();
  const black = moves.filter((_, i) => i % 2 === 1).sort();
  return `${white.join(' ')}|${black.join(' ')}`;
}

/** Family of an opening name: the part before ":" ("Sicilian Defense: Najdorf Variation") */
export function openingFamily(name: string): string {
  const colon = name.indexOf(':');
  return colon > 0 ? name.slice(0, colon).trim() : name;
}

export function buildOpeningBook(tables: string[]): OpeningBook {
  const lines = new Map<string, OpeningInfo>();
  let maxPlies = 0;
  for (const table of tables) {
    for (const line of table.split('\n').slice(1)) {
      const [eco, name, pgn] = line.split('\t');
      if (!eco || !name || !pgn) continue;
      const moves = sanMoves(pgn);
      maxPlies = Math.max(maxPlies, moves.length);
      const key = movesKey(moves);
      // The tables list the main name of a position first
      if (!lines.has(key)) lines.set(key, { eco, name: name.trim(), family: openingFamily(name.trim()) });
    }
  }
  return { lines, maxPlies };
}

/** The deepest named line the game reaches, or undefined if it reaches none */
export function detectOpening(book: OpeningBook, pgn: string): OpeningInfo | undefined {
  const moves = sanMoves(pgn, book.maxPlies);
  for (let plies = moves.length; plies > 0; plies--) {
    const opening = book.lines.get(movesKey(moves.slice(0, plies)));
    if (opening) return opening;
  }
  return undefined;
}

let loading: Promise<OpeningBook> | null = null;

/** The book, loaded and built once (its tables are a separate chunk of about 400 KB) */
export function loadOpeningBook(): Promise<OpeningBook> {
  loading ??= import('./bookData').then(({ TABLES }) => buildOpeningBook(TABLES));
  return loading;
}
