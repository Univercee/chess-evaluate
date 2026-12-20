// The opening tables, kept in their own chunk: imported dynamically by loadOpeningBook()
import a from './data/a.tsv?raw';
import b from './data/b.tsv?raw';
import c from './data/c.tsv?raw';
import d from './data/d.tsv?raw';
import e from './data/e.tsv?raw';
import names from './data/names.tsv?raw';

export const TABLES = [a, b, c, d, e];
/** The names' translations (names.ts) */
export const NAMES = names;
