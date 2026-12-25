import { Chess, Color, Move, PieceSymbol } from 'chess.js';
import { materialBalance, MoveClass, MoveContext, PIECE_VALUES, playUci } from './classify';
import { findTactic, materialSwing, mateTactic, Tactic } from './tactics';

/**
 * Facts about a reviewed move, read off the engine's lines when the move is classified and stored with
 * the review: what Shade's reaction needs (src/review/mascot.ts: the move mates, a blunder gives the queen
 * away) and the tactics the move's comment explains (src/review/tactics.ts, the text in tacticText.ts).
 */
export interface MoveFacts {
  /** The move mates */
  checkmate?: true;
  /** A blunder after which the opponent's best reply line wins the queen */
  givesQueen?: true;
  /** An error: the opponent's tactic it allows (not one the engine's best move allows as well) */
  allows?: Tactic;
  /** An error: the tactic the engine's best move had (not when the move played wins as much) */
  missed?: Tactic;
  /** A good move: its own tactic (a capture of a hanging piece is on the board already, so not that) */
  gets?: Tactic;
}

const ERRORS: ReadonlySet<MoveClass> = new Set(['inaccuracy', 'mistake', 'miss', 'blunder']);
const GOOD: ReadonlySet<MoveClass> = new Set(['brilliant', 'only', 'best', 'excellent', 'good']);

/** Plies of the reply line followed for material: later moves of a short search are less reliable */
const MATERIAL_PLIES = 10;

const other = (color: Color): Color => (color === 'w' ? 'b' : 'w');

/** The facts of a move, or null when there are none. Pure; the same context as classifyMove */
export function moveFacts(ctx: MoveContext, moveClass: MoveClass | null, index = 0): MoveFacts | null {
  if (!moveClass) return null;
  const { fenBefore, playedUci, before } = ctx;
  const top = ctx.after.lines[0];
  if (top?.score.type === 'mate' && top.score.value === 0 && top.pv.length === 0) return { checkmate: true };
  const mover = new Chess(fenBefore).turn();
  const facts: MoveFacts = {};
  const playedLine = [playedUci, ...(top?.pv ?? [])];

  if (ERRORS.has(moveClass)) {
    if (moveClass === 'blunder' && top && top.score.type !== 'mate' && wonPiece(fenBefore, playedLine, other(mover)) === 'q') {
      facts.givesQueen = true;
    }
    const best = before.lines[0];
    const bestLine = best?.pv[0] && best.pv[0] !== playedUci ? best.pv : null;
    // What the opponent's reply wins (measured from before the move, so the move's own capture counts),
    // unless the best move would have given up as much
    if (top) {
      if (top.score.type === 'mate' && top.score.value > 0) {
        facts.allows = mateTactic(fenBefore, playedLine, 1, top.score.value, index) ?? undefined;
      } else {
        const tactic = findTactic(fenBefore, playedLine, 1, index);
        const bestKeeps = bestLine ? materialSwing(fenBefore, bestLine, mover) : 0;
        if (tactic && bestKeeps - materialSwing(fenBefore, playedLine, mover) >= 1) facts.allows = tactic;
      }
    }
    // What the best move had, unless the move played wins as much
    if (best && bestLine) {
      if (best.score.type === 'mate' && best.score.value > 0) {
        facts.missed = mateTactic(fenBefore, bestLine, 0, best.score.value, index) ?? undefined;
      } else {
        const tactic = findTactic(fenBefore, bestLine, 0, index);
        if (tactic && materialSwing(fenBefore, bestLine, mover) - materialSwing(fenBefore, playedLine, mover) >= 1) facts.missed = tactic;
      }
    }
  } else if (GOOD.has(moveClass)) {
    const own = before.lines.find((line) => line.pv[0] === playedUci);
    // The longer of the two lines: a search cut short (a lowerbound) prints only the move and a reply
    const ownLonger = own && own.pv.length >= playedLine.length;
    const line = ownLonger ? own.pv : playedLine;
    // After the move a mate in n is counted without it (the opponent is mated in n − 1 of the mover's moves)
    const fromTop = top && (top.score.type === 'mate' ? { type: 'mate' as const, value: 1 - top.score.value } : { type: top.score.type, value: -top.score.value });
    const score = ownLonger ? own.score : fromTop ?? own?.score;
    if (score?.type === 'mate' && score.value > 1) {
      // Mate in n of the mover's moves, this one the first: shown from the reply
      const mate = mateTactic(fenBefore, line, 0, score.value, index);
      if (mate && mate.line.length > 1) facts.gets = { ...mate, line: mate.line.slice(1), firstPly: index + 1 };
    } else if (score?.type !== 'mate') {
      const tactic = findTactic(fenBefore, line, 0, index);
      if (tactic && tactic.motif.kind !== 'hanging') facts.gets = tactic;
    }
  }

  for (const key of Object.keys(facts) as (keyof MoveFacts)[]) {
    if (facts[key] === undefined) delete facts[key];
  }
  return Object.keys(facts).length ? facts : null;
}

/**
 * The most valuable piece `side` wins along a line from `fen`, counted at its last quiet point (the next
 * move isn't a capture, so an exchange in progress isn't counted half-way); pieces of equal value taken
 * by both sides cancel, and the piece must be worth more than any given for it
 */
function wonPiece(fen: string, ucis: string[], side: Color): PieceSymbol | null {
  const chess = new Chess(fen);
  const moves: Move[] = [];
  // One ply past the limit, to know whether the last counted one is followed by a capture
  for (const uci of ucis.slice(0, MATERIAL_PLIES + 1)) {
    try {
      moves.push(playUci(chess, uci));
    } catch {
      break;
    }
  }
  let end = Math.min(moves.length, MATERIAL_PLIES) - 1;
  while (end >= 0 && moves[end + 1]?.captured) end--;
  if (end < 0) return null;
  if (materialBalance(new Chess(moves[end].after), side) - materialBalance(new Chess(fen), side) < 1) return null;
  const won: PieceSymbol[] = [];
  const lost: PieceSymbol[] = [];
  for (const move of moves.slice(0, end + 1)) {
    if (move.captured) (move.color === side ? won : lost).push(move.captured);
  }
  const byValue = (a: PieceSymbol, b: PieceSymbol) => PIECE_VALUES[b] - PIECE_VALUES[a];
  won.sort(byValue);
  lost.sort(byValue);
  for (let i = won.length - 1; i >= 0; i--) {
    const match = lost.findIndex((piece) => PIECE_VALUES[piece] === PIECE_VALUES[won[i]]);
    if (match >= 0) {
      lost.splice(match, 1);
      won.splice(i, 1);
    }
  }
  if (!won.length || (lost.length && PIECE_VALUES[won[0]] <= PIECE_VALUES[lost[0]])) return null;
  return won[0];
}
