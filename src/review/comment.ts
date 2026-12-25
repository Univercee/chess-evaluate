import { Chess, Color, Move, PieceSymbol } from 'chess.js';
import { materialBalance, MoveClass, MoveContext, PIECE_VALUES, playUci, sacrificedPiece } from './classify';

/**
 * Move comments, step one: the facts a comment is written from (src/review/commentText.ts writes the
 * text, in the site's language, when it is shown). Every fact is read off the engine's own lines, never
 * guessed: what the opponent's best reply line wins after an error, what the engine's best move would
 * have won instead, what a good move's own line wins. Material is counted along the line up to its
 * last quiet point (the next move isn't a capture), so an exchange in progress isn't counted half-way.
 */

/** What a line achieves for the side it favors */
export type Gain =
  /** Mate in `moves` moves of that side */
  | { kind: 'mate'; moves: number }
  /**
   * Material: the most valuable piece won (`count` of them for pawns, else 1), and the most valuable
   * piece given for it, if any (pawns given back aren't named)
   */
  | { kind: 'material'; piece: PieceSymbol; count: number; for?: PieceSymbol }
  /** A pawn promotes, with no material won otherwise */
  | { kind: 'promotion' };

export interface LineFact {
  gain: Gain;
  /** The line's moves (SAN), up to where the gain is reached */
  line: string[];
  /** Index of the line's first move in the game's move list (0-based), for move numbers */
  firstPly: number;
}

export interface MoveComment {
  /** An error: what the opponent's best reply line wins after it */
  allows?: LineFact;
  /** An error: what the engine's best move would have won (only when it isn't the move played) */
  missed?: LineFact;
  /** A good move: what its own line wins */
  gets?: LineFact;
  /** A brilliant move: the piece it sacrifices */
  sacrificed?: PieceSymbol;
  /** The move mates */
  checkmate?: boolean;
}

export const COMMENT_ERRORS: ReadonlySet<MoveClass> = new Set(['inaccuracy', 'mistake', 'miss', 'blunder']);
const COMMENT_GOOD: ReadonlySet<MoveClass> = new Set(['brilliant', 'only', 'best', 'excellent', 'good']);

/** Plies of a line followed for material: later moves of a short search are less reliable */
const MATERIAL_PLIES = 10;
/** Material (in pawns) a line must win to count */
const MIN_MATERIAL = 1;

const other = (color: Color): Color => (color === 'w' ? 'b' : 'w');

export interface CommentContext extends MoveContext {
  /** Index of the move in the game's move list (0-based) */
  index: number;
  /** The mover's own move before the opponent's previous one, to tell a recapture from a capture */
  ownPreviousMove?: { to: string; captured?: string };
}

/**
 * The facts for a move's comment, or null when there is nothing to tell beyond its class. Pure; the
 * same context as classifyMove plus the move's index.
 */
export function describeMove(ctx: CommentContext, moveClass: MoveClass | null): MoveComment | null {
  if (!moveClass) return null;
  const { fenBefore, playedUci, before, after, index } = ctx;
  const mover = new Chess(fenBefore).turn();
  const comment: MoveComment = {};

  const afterTop = after.lines[0];
  if (afterTop?.score.type === 'mate' && afterTop.score.value === 0 && afterTop.pv.length === 0) {
    comment.checkmate = true;
  }

  // The reference position for material: before the opponent's capture, when they just made one, so
  // taking back isn't counted as a win, and not taking back counts as the loss it is. Not when that
  // capture took back what the mover had just taken there (a finished exchange, as a queen trade):
  // the piece it took would count as won along the line, the mover's own capture before it not
  const previous = ctx.previousMove;
  const own = ctx.ownPreviousMove;
  const tookBack = !!own?.captured && own.to === previous?.to;
  const reference =
    previous?.captured && previous.uci && ctx.previousFen && !tookBack
      ? { fen: ctx.previousFen, prefix: [previous.uci] }
      : { fen: fenBefore, prefix: [] as string[] };

  if (COMMENT_ERRORS.has(moveClass)) {
    // The opponent's best reply line after the move
    if (afterTop && !comment.checkmate) {
      if (afterTop.score.type === 'mate' && afterTop.score.value > 0) {
        comment.allows = mateFact(ctx.fenBefore, [playedUci, ...afterTop.pv], 1, afterTop.score.value, index);
      } else {
        comment.allows = materialFact(reference, [playedUci, ...afterTop.pv], 1, other(mover), index);
      }
    }
    // The engine's best move instead
    const best = before.lines[0];
    if (best && best.pv[0] && best.pv[0] !== playedUci) {
      if (best.score.type === 'mate' && best.score.value > 0) {
        comment.missed = mateFact(fenBefore, best.pv, 0, best.score.value, index);
      } else {
        comment.missed = materialFact(reference, best.pv, 0, mover, index);
      }
    }
  } else if (COMMENT_GOOD.has(moveClass) && !comment.checkmate) {
    // The move's own line: its line in the search before it, else the reply line after it
    const playedLine = before.lines.find((line) => line.pv[0] === playedUci);
    const line = playedLine?.pv ?? (afterTop ? [playedUci, ...afterTop.pv] : [playedUci]);
    const score = playedLine?.score ?? (afterTop && { type: afterTop.score.type, value: -afterTop.score.value });
    if (score?.type === 'mate' && score.value > 0) {
      comment.gets = mateFact(fenBefore, line, 0, score.value, index);
    } else {
      comment.gets = materialFact(reference, line, 0, mover, index);
    }
  }

  if (moveClass === 'brilliant') {
    comment.sacrificed = sacrificedPiece(fenBefore, playedUci, ctx.previousFen) ?? undefined;
  }

  for (const key of Object.keys(comment) as (keyof MoveComment)[]) {
    if (comment[key] === undefined) delete comment[key];
  }
  return Object.keys(comment).length ? comment : null;
}

/**
 * A mate line from `fen`: `ucis` played there, shown from `shownFrom` (the side mating moves first
 * there), with `moves` of that side's moves to mate
 */
function mateFact(fen: string, ucis: string[], shownFrom: number, moves: number, index: number): LineFact | undefined {
  const played = playLine(fen, ucis.slice(0, shownFrom + moves * 2 - 1));
  if (played.length <= shownFrom) return undefined;
  return {
    gain: { kind: 'mate', moves },
    line: played.slice(shownFrom).map((move) => move.san),
    firstPly: index + shownFrom,
  };
}

/**
 * What `side` wins along a line: `reference.prefix` and then `ucis` played from `reference.fen`, the
 * line shown from `ucis[shownFrom]` (whose index in the game is `index + shownFrom`). Undefined when
 * `side` doesn't come out ahead by MIN_MATERIAL at the line's last quiet point.
 */
function materialFact(
  reference: { fen: string; prefix: string[] },
  ucis: string[],
  shownFrom: number,
  side: Color,
  index: number,
): LineFact | undefined {
  const all = [...reference.prefix, ...ucis];
  const offset = reference.prefix.length;
  // One ply past the limit, to know whether the last counted one is followed by a capture
  const moves = playLine(reference.fen, all.slice(0, offset + shownFrom + MATERIAL_PLIES + 1));
  const lastAllowed = Math.min(moves.length, offset + shownFrom + MATERIAL_PLIES) - 1;
  // Quiet points: the next move isn't a capture, or the line ends there
  const balanceAt = (i: number) => materialBalance(new Chess(moves[i].after), side);
  const quiet: { index: number; balance: number }[] = [];
  for (let i = offset + shownFrom; i <= lastAllowed; i++) {
    if (!moves[i + 1]?.captured) quiet.push({ index: i, balance: balanceAt(i) });
  }
  if (!quiet.length) return undefined;
  // Material is counted at the last quiet point, and the line shown up to the first quiet point from
  // which it stays the same, so it ends where the material is won
  const final = quiet[quiet.length - 1].balance;
  let from = quiet.length - 1;
  while (from > 0 && quiet[from - 1].balance === final) from--;
  const cut = quiet[from].index;

  const swing = final - materialBalance(new Chess(reference.fen), side);
  if (swing < MIN_MATERIAL) return undefined;

  // Pieces each side took, equal values cancelling (a knight for a bishop is no gain)
  const won: PieceSymbol[] = [];
  const lost: PieceSymbol[] = [];
  for (const move of moves.slice(0, cut + 1)) {
    if (move.captured) (move.color === side ? won : lost).push(move.captured);
  }
  won.sort(byValue);
  lost.sort(byValue);
  for (let i = won.length - 1; i >= 0; i--) {
    const match = lost.findIndex((piece) => PIECE_VALUES[piece] === PIECE_VALUES[won[i]]);
    if (match >= 0) {
      lost.splice(match, 1);
      won.splice(i, 1);
    }
  }

  const promoted = moves.slice(0, cut + 1).some((move) => move.color === side && move.promotion);
  let gain: Gain | undefined;
  // The piece won must be worth more than any given for it; otherwise the swing came from a promotion
  if (won.length && (!lost.length || PIECE_VALUES[won[0]] > PIECE_VALUES[lost[0]])) {
    const piece = won[0];
    const given = lost.find((p) => p !== 'p');
    gain = {
      kind: 'material',
      piece,
      count: piece === 'p' ? won.filter((p) => p === 'p').length : 1,
      ...(given && PIECE_VALUES[given] < PIECE_VALUES[piece] ? { for: given } : {}),
    };
  } else if (promoted) {
    gain = { kind: 'promotion' };
  }
  if (!gain) return undefined;

  return {
    gain,
    line: moves.slice(offset + shownFrom, cut + 1).map((move) => move.san),
    firstPly: index + shownFrom,
  };
}

const byValue = (a: PieceSymbol, b: PieceSymbol) => PIECE_VALUES[b] - PIECE_VALUES[a];

/** The moves of a UCI line played from `fen`, up to the first one that doesn't parse */
function playLine(fen: string, ucis: string[]): Move[] {
  const chess = new Chess(fen);
  const moves: Move[] = [];
  for (const uci of ucis) {
    try {
      moves.push(playUci(chess, uci));
    } catch {
      break;
    }
  }
  return moves;
}
