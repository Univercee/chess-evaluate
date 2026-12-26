import { Chess, Color, Move, PieceSymbol } from 'chess.js';
import { materialBalance, MoveClass, MoveContext, PIECE_VALUES, playUci } from './classify';
import { acceptedSacrifice, findTactic, materialSwing, mateTactic, netCaptures, playLine, Tactic, wasThreatened } from './tactics';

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
  /** The allowed tactic was threatened before the move already: the move ignored the threat */
  threat?: true;
  /** An error: the tactic the engine's best move had (not when the move played wins as much) */
  missed?: Tactic;
  /** A good move: its own tactic (taking a hanging or underdefended piece is on the board already, so not that) */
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
        // The best move keeps more material, or keeps the very piece that falls (it may lose another one)
        const keepsPiece = (motif: Tactic['motif']) =>
          (motif.kind === 'hanging' || motif.kind === 'underdefended' || motif.kind === 'material') &&
          !(bestLine && takesOn(fenBefore, bestLine, motif.square));
        if (tactic && (bestKeeps - materialSwing(fenBefore, playedLine, mover) >= 1 || keepsPiece(tactic.motif))) facts.allows = tactic;
        // A sacrifice the line declines because taking it runs into a fork (not one the best move allows too)
        else if (!tactic && !(bestLine && acceptedSacrifice(fenBefore, bestLine, 1, index))) {
          facts.allows = acceptedSacrifice(fenBefore, playedLine, 1, index) ?? undefined;
        }
      }
      if (facts.allows && wasThreatened(fenBefore, top.pv, facts.allows, index + 1)) facts.threat = true;
    }
    // What the best move had, unless the move played wins as much
    if (best && bestLine) {
      if (best.score.type === 'mate' && best.score.value > 0) {
        facts.missed = mateTactic(fenBefore, bestLine, 0, best.score.value, index) ?? undefined;
      } else {
        const tactic = findTactic(fenBefore, bestLine, 0, index);
        // The best move's own motif only: one made later in its line isn't what that move did; and taking
        // back what the opponent's last move has just taken is no win
        if (tactic?.at || (tactic && takesBack(tactic, ctx.previousMove))) facts.missed = undefined;
        else if (tactic && materialSwing(fenBefore, bestLine, mover) - materialSwing(fenBefore, playedLine, mover) >= 1) facts.missed = tactic;
        else if (!tactic) facts.missed = acceptedSacrifice(fenBefore, bestLine, 0, index) ?? undefined;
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
      // Its own motif only, not one made later in the line; a piece won by no named motif isn't told for a
      // good move (most often it gets back what was given before)
      if (tactic?.at) facts.gets = undefined;
      else if (tactic && !['hanging', 'underdefended', 'material'].includes(tactic.motif.kind)) facts.gets = tactic;
      else if (!tactic) facts.gets = acceptedSacrifice(fenBefore, line, 0, index) ?? undefined;
    }
  }

  for (const key of Object.keys(facts) as (keyof MoveFacts)[]) {
    if (facts[key] === undefined) delete facts[key];
  }
  return Object.keys(facts).length ? facts : null;
}

/** Whether a tactic only takes back, on its square, what the opponent's last move has just taken there */
function takesBack(tactic: Tactic, previous: MoveContext['previousMove']): boolean {
  const m = tactic.motif;
  if (!previous?.captured || !('square' in m) || m.square !== previous.to) return false;
  return PIECE_VALUES[previous.captured as PieceSymbol] >= PIECE_VALUES[m.piece];
}

/** Whether the opponent of the side to move in `fen` captures on `square` along a line from it (within MATERIAL_PLIES) */
function takesOn(fen: string, ucis: string[], square: string): boolean {
  const opponent = other(new Chess(fen).turn());
  return playLine(fen, ucis.slice(0, MATERIAL_PLIES)).some((move) => move.color === opponent && move.captured && move.to === square);
}

/**
 * The most valuable piece `side` wins along a line from `fen`, counted at its last quiet point (the next
 * move isn't a capture, so an exchange in progress isn't counted half-way); pieces of equal value taken
 * by both sides cancel (netCaptures), and the piece must be worth more than any given for it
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
  const { won, lost } = netCaptures(moves.slice(0, end + 1), side);
  if (!won.length || (lost.length && PIECE_VALUES[won[0]] <= PIECE_VALUES[lost[0]])) return null;
  return won[0];
}
