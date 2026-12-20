import { OpeningInfo } from '../importers/types';
import { setOpeningNames } from './names';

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
  /** The same by the moves in the table's own order: it names a position two rows reach differently */
  ordered: Map<string, OpeningInfo>;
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
  const ordered = new Map<string, OpeningInfo>();
  let maxPlies = 0;
  for (const { eco, name, moves } of tableLines(tables)) {
    maxPlies = Math.max(maxPlies, moves.length);
    const key = movesKey(moves);
    const opening = { eco, name, family: openingFamily(name) };
    ordered.set(moves.join(' '), opening);
    if (!lines.has(key)) lines.set(key, opening);
  }
  return { lines, ordered, maxPlies };
}

/** The name of exactly this position, or undefined when the tables don't name it */
export function openingAt(book: OpeningBook, sans: string[]): OpeningInfo | undefined {
  const moves = sans.map(normalizeSan);
  return book.ordered.get(moves.join(' ')) ?? book.lines.get(movesKey(moves));
}

/** The deepest named line the game reaches, or undefined if it reaches none */
export function detectOpening(book: OpeningBook, pgn: string): OpeningInfo | undefined {
  const moves = sanMoves(pgn, book.maxPlies);
  for (let plies = moves.length; plies > 0; plies--) {
    const opening = openingAt(book, moves.slice(0, plies));
    if (opening) return opening;
  }
  return undefined;
}

/** A book move from a position */
export interface Continuation {
  san: string;
  /** Table lines that go through it */
  lines: number;
}

/** Every position along the table lines (see movesKey), with the book moves from it */
export type BookTree = Map<string, Map<string, number>>;

/** Moves of each table row, with its names */
function* tableLines(tables: string[]): Generator<{ eco: string; name: string; moves: string[] }> {
  for (const table of tables) {
    for (const line of table.split('\n').slice(1)) {
      const [eco, name, pgn] = line.split('\t');
      if (eco && name && pgn) yield { eco, name: name.trim(), moves: sanMoves(pgn) };
    }
  }
}

export function buildBookTree(tables: string[]): BookTree {
  const tree: BookTree = new Map();
  const at = (moves: string[]) => {
    const key = movesKey(moves);
    let next = tree.get(key);
    if (!next) tree.set(key, (next = new Map()));
    return next;
  };
  for (const { moves } of tableLines(tables)) {
    moves.forEach((san, i) => {
      const next = at(moves.slice(0, i));
      next.set(san, (next.get(san) ?? 0) + 1);
    });
    at(moves);
  }
  return tree;
}

/**
 * Which moves of a game (from the standard starting position) are theory: the position after the move
 * is on a table line. A game can come back to theory by transposition.
 */
export function bookMoves(tree: BookTree, sans: string[]): boolean[] {
  const moves = sans.map(normalizeSan);
  return moves.map((_, i) => tree.has(movesKey(moves.slice(0, i + 1))));
}

/** The book moves after these moves, the most branched first; empty at a line's end and out of theory */
export function continuations(tree: BookTree, sans: string[]): Continuation[] {
  const next = tree.get(movesKey(sans.map(normalizeSan)));
  return [...(next ?? [])].map(([san, lines]) => ({ san, lines })).sort((a, b) => b.lines - a.lines || a.san.localeCompare(b.san));
}

/** A named opening, with the shortest line that reaches it */
export interface CatalogEntry {
  eco: string;
  name: string;
  moves: string[];
}

export interface CatalogFamily {
  name: string;
  /** By name; the family's own line first, when it has one */
  entries: CatalogEntry[];
}

/** Every named opening by family, the families with the most variations first */
export function openingCatalog(tables: string[]): CatalogFamily[] {
  const entries = new Map<string, CatalogEntry>();
  for (const line of tableLines(tables)) {
    const known = entries.get(line.name);
    if (!known || line.moves.length < known.moves.length) entries.set(line.name, line);
  }
  const families = new Map<string, CatalogEntry[]>();
  for (const entry of entries.values()) {
    const family = openingFamily(entry.name);
    const list = families.get(family);
    if (list) list.push(entry);
    else families.set(family, [entry]);
  }
  return [...families]
    .map(([name, list]) => ({
      name,
      entries: list.sort((a, b) => Number(b.name === name) - Number(a.name === name) || a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => b.entries.length - a.entries.length || a.name.localeCompare(b.name));
}

/**
 * Openings whose name has every word of the query, or whose ECO code starts with it ("B9", "najdorf
 * english"). `translate` gives the name in the site's language: both it and the English one are searched
 */
export function searchCatalog(catalog: CatalogFamily[], query: string, translate?: (name: string) => string): CatalogEntry[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const entries = catalog.flatMap((family) => family.entries);
  return entries
    .filter(({ eco, name }) => {
      const text = plain(translate ? `${name} ${translate(name)}` : name);
      return words.every((word) => text.includes(word) || (/^[a-e]\d{1,2}$/.test(word) && eco.toLowerCase().startsWith(word)));
    })
    .sort((a, b) => a.moves.length - b.moves.length || a.name.localeCompare(b.name));
}

/** Lower case, without accents and apostrophes: "Réti" is found by "reti", "King's" by "kings" */
const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase();

/** The opening of a game as each side played it */
export interface SideOpenings {
  w?: SideOpening;
  b?: SideOpening;
}

export interface SideOpening extends OpeningInfo {
  /** Moves of the game that reach it */
  plies: number;
}

/**
 * Per side, the deepest named line that one of its own moves reached: in 1.e4 e5 2.Nf3 Nc6 3.Bb5 a6
 * White played the Ruy Lopez and Black its Morphy Defense. For a game from the standard position.
 */
export function openingsBySide(book: OpeningBook, sans: string[]): SideOpenings {
  const sides: SideOpenings = {};
  const moves = sans.slice(0, book.maxPlies);
  for (let plies = moves.length; plies > 0 && !(sides.w && sides.b); plies--) {
    const side = plies % 2 === 1 ? 'w' : 'b';
    if (sides[side]) continue;
    const opening = openingAt(book, moves.slice(0, plies));
    if (opening) sides[side] = { ...opening, plies };
  }
  return sides;
}

/** Loads once; a failed load (the connection dropped) is tried again the next time */
function once<T>(load: () => Promise<T>): () => Promise<T> {
  let loading: Promise<T> | null = null;
  return () =>
    (loading ??= load().catch((error) => {
      loading = null;
      throw error;
    }));
}

// The tables are a separate chunk of about 450 KB (70 KB compressed); each structure is built on first use
const loadTables = () =>
  import('./bookData').then(({ TABLES, NAMES }) => {
    setOpeningNames(NAMES);
    return TABLES;
  });

/** The named lines, for detectOpening */
export const loadOpeningBook = once(() => loadTables().then(buildOpeningBook));
/** Every position of the theory */
export const loadBookTree = once(() => loadTables().then(buildBookTree));
/** The list of openings */
export const loadCatalog = once(() => loadTables().then(openingCatalog));
