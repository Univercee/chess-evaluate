import type { PieceSymbol } from 'chess.js';
import type { TranslationKey } from '../i18n';
import type { MoveClass } from './classify';
import { COMMENT_ERRORS, Gain, LineFact, MoveComment } from './comment';
import { moveNumberLabel, StartInfo } from '../startPosition';

/**
 * Move comments, step two: the text of a move's comment from its facts (src/review/comment.ts), in
 * the site's language. Whole sentences are translation keys with placeholders; only piece names and
 * counts are put in, in the form the sentence needs (Russian declines them), so the sentences read
 * naturally in every language. Takes the translator as an argument (`t` in the app), so it stays pure.
 * Shade says the text after his own line (MoveCommentary), so it holds only what his line can't: the
 * lines that win or lose something, the piece sacrificed, the stronger move (the standing is on the
 * eval bar); a mate, an only move or a plain best, book or forced move get no text, as his line tells them.
 */

export type Translate = (key: TranslationKey) => string;

/** Moves of a line shown whole in a comment; a longer one skips its middle ("…") */
const SHOWN_PLIES = 4;

export interface CommentTextInput {
  moveClass: MoveClass | null;
  comment: MoveComment | null;
  /** The engine's best move in the position before the move (SAN) */
  bestSan?: string;
  start: StartInfo;
}

/** The comment's sentences, joined by spaces; empty when there is nothing his line doesn't say */
export function moveCommentText(input: CommentTextInput, t: Translate, locale: string): string {
  const { moveClass, comment, bestSan, start } = input;
  if (!moveClass) return '';
  const fill = (key: TranslationKey, values: Record<string, string>) =>
    Object.entries(values).reduce((text, [name, value]) => text.replace(`{${name}}`, value), t(key));
  const line = (fact: LineFact) => formatLine(fact, start);
  const material = (gain: Extract<Gain, { kind: 'material' }>) => materialPhrase(gain, t, locale);
  const moves = (n: number) => plural('comment.moves', n, t, locale);

  if (comment?.checkmate) return '';

  if (COMMENT_ERRORS.has(moveClass)) {
    const sentences: string[] = [];
    const allows = comment?.allows;
    if (allows) {
      const { gain } = allows;
      if (gain.kind === 'mate') sentences.push(fill('comment.allowsMate', { moves: moves(gain.moves), line: line(allows) }));
      else if (gain.kind === 'material') sentences.push(fill('comment.loses', { material: material(gain), line: line(allows) }));
      else sentences.push(fill('comment.allowsPromotion', { line: line(allows) }));
    }
    const missed = comment?.missed;
    if (missed && bestSan) {
      const { gain } = missed;
      const values = { best: bestSan, line: line(missed) };
      if (gain.kind === 'mate') sentences.push(fill('comment.missedMate', { ...values, moves: moves(gain.moves) }));
      else if (gain.kind === 'material') sentences.push(fill('comment.missedMaterial', { ...values, material: material(gain) }));
      else sentences.push(fill('comment.missedPromotion', values));
    }
    // A miss is about the chance let go: say it first
    if (moveClass === 'miss') sentences.reverse();
    return sentences.join(' ');
  }

  const sentences: string[] = [];
  if (moveClass === 'brilliant' && comment?.sacrificed && comment.sacrificed !== 'p' && comment.sacrificed !== 'k') {
    sentences.push(fill('comment.sacrifice', { piece: t(`comment.gen.${comment.sacrificed}`) }));
  }
  const gets = comment?.gets;
  if (gets) {
    const { gain } = gets;
    if (gain.kind === 'mate') sentences.push(fill('comment.mates', { moves: moves(gain.moves), line: line(gets) }));
    else if (gain.kind === 'material') sentences.push(fill('comment.wins', { material: material(gain), line: line(gets) }));
    else sentences.push(fill('comment.promotes', { line: line(gets) }));
  }
  if (sentences.length === 0 && moveClass === 'good' && bestSan) sentences.push(fill('comment.good', { best: bestSan }));
  return sentences.join(' ');
}

/**
 * "12...Bxf7+ 13.Kxf7 Ng5+": the number before the first move and before each of White's. A long line
 * shows its start and its last move, where the gain is reached: "4.Nxd4 exd4 … 8.Bxb7"
 */
export function formatLine({ line, firstPly }: LineFact, start: StartInfo): string {
  const numbered = (i: number, always: boolean) => {
    const label = moveNumberLabel(firstPly + i, start);
    return always || !label.endsWith('...') ? `${label}${line[i]}` : line[i];
  };
  if (line.length <= SHOWN_PLIES) return line.map((_, i) => numbered(i, i === 0)).join(' ');
  const head = line.slice(0, SHOWN_PLIES - 2).map((_, i) => numbered(i, i === 0));
  return [...head, '…', numbered(line.length - 1, true)].join(' ');
}

/** "a knight", "the exchange", "a queen for a rook", "two pawns", in the form the sentences take */
function materialPhrase(gain: Extract<Gain, { kind: 'material' }>, t: Translate, locale: string): string {
  const { piece, count } = gain;
  const given = gain.for;
  if (piece === 'r' && (given === 'n' || given === 'b')) return t('comment.exchange');
  if (piece === 'p') return count > 1 ? plural('comment.pawns', count, t, locale) : t('comment.acc.p');
  const name = t(accKey(piece));
  return given ? t('comment.materialFor').replace('{piece}', name).replace('{for}', t(accKey(given))) : name;
}

// A king is never won: the fallback only satisfies the types
const accKey = (piece: PieceSymbol): TranslationKey => (piece === 'k' ? 'comment.acc.q' : `comment.acc.${piece}`);

type PluralBase = 'comment.moves' | 'comment.pawns';

/** "{n} pawns" in the language's plural form of n (Russian: 2 пешки, 5 пешек) */
function plural(base: PluralBase, n: number, t: Translate, locale: string): string {
  const category = new Intl.PluralRules(locale).select(n);
  const form = category === 'one' || category === 'few' || category === 'many' ? category : 'other';
  return t(`${base}.${form}`).replace('{n}', String(n));
}
