import type { PieceSymbol } from 'chess.js';
import type { TranslationKey } from '../i18n';
import type { MoveClass } from './classify';
import type { MoveFacts } from './moveFacts';
import type { Motif, Tactic } from './tactics';
import { moveNumberLabel, StartInfo } from '../startPosition';

/**
 * The move's comment after Shade's line: the tactic the move allows or missed, or its own (facts from
 * src/review/moveFacts.ts), in the site's language. Whole sentences are translation keys with
 * placeholders (an allowed tactic that was threatened before the move says the move ignored the threat);
 * piece names are put in in the case the sentence needs (`piece.nom|acc|ins.*`: Russian
 * declines them). A move with no tactic found, or a checkmating one, gets no text. Pure: it takes the
 * translator.
 */

export type Translate = (key: TranslationKey) => string;

export interface TacticTextInput {
  moveClass: MoveClass | null;
  facts: MoveFacts | null;
  /** The engine's best move in the position before the move (SAN) */
  bestSan?: string;
  start: StartInfo;
}

/** A sentence of the comment, with the line it tells about */
export interface CommentSentence {
  text: string;
  tactic?: Tactic;
}

const ERRORS: ReadonlySet<MoveClass> = new Set(['inaccuracy', 'mistake', 'miss', 'blunder']);
const GOOD: ReadonlySet<MoveClass> = new Set(['brilliant', 'only', 'best', 'excellent', 'good']);
/** Moves of a line shown whole; a longer one skips its middle ("…") */
const SHOWN_PLIES = 4;

export function tacticSentences(input: TacticTextInput, t: Translate, locale: string): CommentSentence[] {
  const { moveClass, facts, bestSan, start } = input;
  if (!moveClass || facts?.checkmate) return [];
  const say = (key: TranslationKey, values: Record<string, string>) => {
    const text = Object.entries(values).reduce((s, [name, v]) => s.split(`{${name}}`).join(v), t(key));
    return text.charAt(0).toUpperCase() + text.slice(1);
  };
  const piece = (form: 'nom' | 'gen' | 'acc' | 'ins' | 'with', p: PieceSymbol) => t(`piece.${form}.${p}` as TranslationKey);
  // "the king, the queen and the rook"
  const list = (pieces: PieceSymbol[]) => {
    const names = pieces.map((p) => piece('acc', p));
    return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(t('piece.comma'))}${t('piece.and')}${names[names.length - 1]}`;
  };

  /**
   * The sentence of a tactic: `role` allows (the opponent's), threat (the opponent's, threatened before
   * the move), missed (the best move's) or gets (the move's own)
   */
  const sentence = (tactic: Tactic, role: 'allows' | 'threat' | 'missed' | 'gets'): CommentSentence | null => {
    const m: Motif = tactic.motif;
    const line = formatLine(tactic, start);
    // The move that makes the motif, with the moves leading to it
    const move = formatLine({ ...tactic, line: tactic.line.slice(0, (tactic.at ?? 0) + 1) }, start);
    const best = bestSan ?? '';
    const key = (name: string) => `tactic.${role}.${name}` as TranslationKey;
    if (tactic.sacrifice && m.kind === 'fork') {
      // A declined sacrifice: "Allows a bishop sacrifice 10...Bxf2+: after 11.Kxf2, 11...Ng4+ forks …"
      const ply = (i: number) => formatLine({ line: [tactic.line[i]], firstPly: tactic.firstPly + i }, start);
      const text = say(key('sacrifice'), {
        sacrifice: piece('gen', tactic.sacrifice),
        first: ply(0),
        accept: ply(1),
        fork: ply(2),
        targets: list(m.targets),
        best,
      });
      return { text, tactic };
    }
    let text: string;
    switch (m.kind) {
      case 'mate':
        text = say(key('mate'), { moves: plural(m.moves, t, locale), line, best });
        break;
      case 'hanging':
        if (role === 'gets') return null;
        text = say(key('hanging'), { piece: piece(role === 'allows' ? 'nom' : 'acc', m.piece), square: m.square, line, best });
        break;
      case 'underdefended':
        if (role === 'gets') return null;
        text = say(key('underdefended'), { piece: piece('acc', m.piece), square: m.square, line, best });
        break;
      case 'fork':
        text = say(key('fork'), { move, targets: list(m.targets), attacker: piece('ins', m.attacker), best });
        break;
      case 'pin':
        text = say(key('pin'), { move, front: piece('acc', m.front), back: piece('with', m.back), best });
        break;
      case 'skewer':
        text = say(key('skewer'), { move, front: piece('acc', m.front), back: piece('acc', m.back), best });
        break;
      case 'discovered':
        text = m.check
          ? say(key('discoveredCheck'), { move, best })
          : say(key('discovered'), { move, piece: piece('nom', m.piece), target: piece('acc', m.target), best });
        break;
      case 'material':
        if (role === 'gets') return null;
        text = say(key('material'), { piece: piece(role === 'threat' ? 'gen' : 'acc', m.piece), line, best });
        break;
      case 'promotion':
        text = say(key('promotion'), { line, best });
        break;
    }
    return { text, tactic };
  };

  const sentences: CommentSentence[] = [];
  if (ERRORS.has(moveClass)) {
    const allows = facts?.allows && sentence(facts.allows, facts.threat ? 'threat' : 'allows');
    const missed = facts?.missed && bestSan ? sentence(facts.missed, 'missed') : null;
    if (allows) sentences.push(allows);
    if (missed) sentences.push(missed);
    // A miss is about the chance let go: say it first
    if (moveClass === 'miss') sentences.reverse();
  } else if (GOOD.has(moveClass)) {
    const gets = facts?.gets && sentence(facts.gets, 'gets');
    if (gets) sentences.push(gets);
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
