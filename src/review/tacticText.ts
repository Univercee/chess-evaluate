import type { PieceSymbol } from 'chess.js';
import type { TranslationKey } from '../i18n';
import type { MoveClass } from './classify';
import type { MoveFacts } from './moveFacts';
import type { Motif, Tactic } from './tactics';
import { moveNumberLabel, StartInfo } from '../startPosition';

/**
 * The move's comment after Shade's line: the tactic the move allows or missed, or its own (facts from
 * src/review/moveFacts.ts), in the site's language. Whole sentences are translation keys with
 * placeholders; piece names are put in in the case the sentence needs (`piece.nom|acc|ins.*`: Russian
 * declines them). When no tactic explains the move, it says only that the position got worse (an error)
 * or better (a good move that gained on the position before the opponent's last move). Pure: it takes
 * the translator.
 */

export type Translate = (key: TranslationKey) => string;

export interface TacticTextInput {
  moveClass: MoveClass | null;
  facts: MoveFacts | null;
  /** The engine's best move in the position before the move (SAN) */
  bestSan?: string;
  /** The mover's win-% after the move and after their own previous move (two plies earlier), if known */
  win?: { after: number; before: number };
  start: StartInfo;
}

/** A sentence of the comment, with the line it tells about */
export interface CommentSentence {
  text: string;
  tactic?: Tactic;
}

const ERRORS: ReadonlySet<MoveClass> = new Set(['inaccuracy', 'mistake', 'miss', 'blunder']);
const GOOD: ReadonlySet<MoveClass> = new Set(['brilliant', 'only', 'best', 'excellent', 'good']);
/** Win-% a good move must have gained over the mover's previous position to say it got better */
const BETTER_MIN_GAIN = 10;
/** Moves of a line shown whole; a longer one skips its middle ("…") */
const SHOWN_PLIES = 4;

export function tacticSentences(input: TacticTextInput, t: Translate, locale: string): CommentSentence[] {
  const { moveClass, facts, bestSan, win, start } = input;
  if (!moveClass || facts?.checkmate) return [];
  const say = (key: TranslationKey, values: Record<string, string>) => {
    const text = Object.entries(values).reduce((s, [name, v]) => s.split(`{${name}}`).join(v), t(key));
    return text.charAt(0).toUpperCase() + text.slice(1);
  };
  const piece = (form: 'nom' | 'acc' | 'ins', p: PieceSymbol) => t(`piece.${form}.${p}` as TranslationKey);
  const list = (pieces: PieceSymbol[]) => pieces.map((p) => piece('acc', p)).join(t('piece.and'));

  /** The sentence of a tactic: `role` allows (the opponent's), missed (the best move's) or gets (the move's own) */
  const sentence = (tactic: Tactic, role: 'allows' | 'missed' | 'gets'): CommentSentence | null => {
    const m: Motif = tactic.motif;
    const line = formatLine(tactic, start);
    const move = formatLine({ ...tactic, line: tactic.line.slice(0, 1) }, start);
    const best = bestSan ?? '';
    const key = (name: string) => `tactic.${role}.${name}` as TranslationKey;
    let text: string;
    switch (m.kind) {
      case 'mate':
        text = say(key('mate'), { moves: plural(m.moves, t, locale), line, best });
        break;
      case 'hanging':
        if (role === 'gets') return null;
        text = say(key('hanging'), { piece: piece(role === 'allows' ? 'nom' : 'acc', m.piece), square: m.square, line, best });
        break;
      case 'fork':
        text = say(key('fork'), { move, targets: list(m.targets), attacker: piece('ins', m.attacker), best });
        break;
      case 'pin':
        text = say(key('pin'), { move, front: piece('acc', m.front), back: piece('ins', m.back), best });
        break;
      case 'skewer':
        text = say(key('skewer'), { move, front: piece('acc', m.front), back: piece('acc', m.back), best });
        break;
      case 'discovered':
        text = m.check
          ? say(key('discoveredCheck'), { move, best })
          : say(key('discovered'), { move, piece: piece('nom', m.piece), target: piece('acc', m.target), best });
        break;
      case 'promotion':
        text = say(key('promotion'), { line, best });
        break;
    }
    return { text, tactic };
  };

  const sentences: CommentSentence[] = [];
  if (ERRORS.has(moveClass)) {
    const allows = facts?.allows && sentence(facts.allows, 'allows');
    const missed = facts?.missed && bestSan ? sentence(facts.missed, 'missed') : null;
    if (allows) sentences.push(allows);
    if (missed) sentences.push(missed);
    // A miss is about the chance let go: say it first
    if (moveClass === 'miss') sentences.reverse();
    if (!sentences.length) sentences.push({ text: t('tactic.worse') });
  } else if (GOOD.has(moveClass)) {
    const gets = facts?.gets && sentence(facts.gets, 'gets');
    if (gets) sentences.push(gets);
    else if (win && win.after - win.before >= BETTER_MIN_GAIN) sentences.push({ text: t('tactic.better') });
  }
  return sentences;
}

/** The comment as one text */
export function tacticText(input: TacticTextInput, t: Translate, locale: string): string {
  return tacticSentences(input, t, locale).map((s) => s.text).join(' ');
}

/** "2 хода" in the language's plural form of n */
function plural(n: number, t: Translate, locale: string): string {
  const category = new Intl.PluralRules(locale).select(n);
  const form = category === 'one' || category === 'few' || category === 'many' ? category : 'other';
  return t(`tactic.moves.${form}` as TranslationKey).replace('{n}', String(n));
}

/**
 * "12...Bxf7+ 13.Kxf7 Ng5+": the number before the first move and before each of White's. A long line
 * shows its start and its last move, where the gain is reached: "4.Nxd4 exd4 … 8.Bxb7"
 */
export function formatLine({ line, firstPly }: { line: string[]; firstPly: number }, start: StartInfo): string {
  const numbered = (i: number, always: boolean) => {
    const label = moveNumberLabel(firstPly + i, start);
    return always || !label.endsWith('...') ? `${label}${line[i]}` : line[i];
  };
  if (line.length <= SHOWN_PLIES) return line.map((_, i) => numbered(i, i === 0)).join(' ');
  const head = line.slice(0, SHOWN_PLIES - 2).map((_, i) => numbered(i, i === 0));
  return [...head, '…', numbered(line.length - 1, true)].join(' ');
}
