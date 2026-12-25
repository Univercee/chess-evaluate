import { Chess, Color, Move, PieceSymbol, Square } from 'chess.js';
import { materialBalance, PIECE_VALUES, playUci } from './classify';

/**
 * Tactics in an engine line: the motif that makes the line win, found on the board and checked against
 * the line itself, so a comment states only what the line shows. A line wins when its first side comes
 * out ahead in material at the line's last quiet point (no capture follows), soon enough to be forced;
 * the motif is then read off that side's first move: a mate (from the engine's score), a piece left
 * hanging, a fork, a pin, a skewer, a discovered attack or check, or a pawn promoting. A line that wins
 * but by none of them has no tactic: the comment then says only that the position got worse or better.
 */

export type Motif =
  /** Mate in `moves` moves of the line's side */
  | { kind: 'mate'; moves: number }
  /** The line's first move takes a piece that is undefended, or with a cheaper piece */
  | { kind: 'hanging'; piece: PieceSymbol; square: Square }
  /** The first move's piece attacks two or more targets at once (most valuable first), one of them falls */
  | { kind: 'fork'; attacker: PieceSymbol; targets: PieceSymbol[] }
  /** The first move's piece attacks `front`, which can't leave without exposing `back`; `front` falls */
  | { kind: 'pin'; front: PieceSymbol; back: PieceSymbol }
  /** The first move's piece attacks `front`, which has to move away and leave `back` behind it to fall */
  | { kind: 'skewer'; front: PieceSymbol; back: PieceSymbol }
  /** The first move uncovers a line piece of its side, which then checks the king or attacks the piece that falls */
  | { kind: 'discovered'; piece: PieceSymbol; target: PieceSymbol; check: boolean }
  /** A pawn of the line's side promotes */
  | { kind: 'promotion' };

export interface Tactic {
  motif: Motif;
  /** The line's moves (SAN) from its side's first move to where the gain is reached */
  line: string[];
  /** Index of the line's first shown move in the game's move list (0-based), for move numbers */
  firstPly: number;
}

/** Plies of a line followed for material: later moves of a short search are less reliable */
const LINE_PLIES = 10;
/** Plies, from the line's side's first move, in which a piece must fall to count as a tactic */
const PIECE_PLIES = 6;
/** Plies in which a pawn must fall: a pawn won later isn't forced */
const PAWN_PLIES = 4;
/** Material (in pawns) a line must win */
const MIN_MATERIAL = 1;

const value = (piece: PieceSymbol) => (piece === 'k' ? 100 : PIECE_VALUES[piece]);
const other = (color: Color): Color => (color === 'w' ? 'b' : 'w');

/** The moves of a UCI line played from `fen`, up to the first one that doesn't parse */
export function playLine(fen: string, ucis: string[]): Move[] {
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

/** Quiet points of played moves from `from` on, within LINE_PLIES of it: indexes after which no capture
 *  follows, with `side`'s material there */
function quietPoints(moves: Move[], from: number, side: Color) {
  const last = Math.min(moves.length, from + LINE_PLIES) - 1;
  const points: { index: number; balance: number }[] = [];
  for (let i = from; i <= last; i++) {
    if (!moves[i + 1]?.captured) points.push({ index: i, balance: materialBalance(new Chess(moves[i].after), side) });
  }
  return points;
}

/** What `side` comes out with along a line from `fen`, in pawns, at its last quiet point (0 for none) */
export function materialSwing(fen: string, ucis: string[], side: Color): number {
  const moves = playLine(fen, ucis.slice(0, LINE_PLIES + 1));
  const points = quietPoints(moves, 0, side);
  if (!points.length) return 0;
  return points[points.length - 1].balance - materialBalance(new Chess(fen), side);
}

/** A mate line: `ucis` from `fen`, shown from `shownFrom` (the mating side's first move), `moves` of its moves */
export function mateTactic(fen: string, ucis: string[], shownFrom: number, moves: number, index: number): Tactic | null {
  const played = playLine(fen, ucis.slice(0, shownFrom + moves * 2 - 1));
  if (played.length <= shownFrom) return null;
  return { motif: { kind: 'mate', moves }, line: played.slice(shownFrom).map((move) => move.san), firstPly: index + shownFrom };
}

/**
 * The tactic of a line: `ucis` played from `fen`, the tactic's side making `ucis[shownFrom]` (index
 * `index + shownFrom` in the game). Material is counted from `fen`, so a capture just before the shown
 * part (the move an error is about) counts too. Null when the line doesn't win, wins too late or too
 * slowly (a pawn only by checks and captures after the first move), or by no motif known here.
 */
export function findTactic(fen: string, ucis: string[], shownFrom: number, index: number): Tactic | null {
  const moves = playLine(fen, ucis.slice(0, shownFrom + LINE_PLIES + 1));
  if (moves.length <= shownFrom) return null;
  const side = moves[shownFrom].color;
  const points = quietPoints(moves, shownFrom, side);
  if (!points.length) return null;
  const final = points[points.length - 1].balance;
  // The line is cut where the side first has what it keeps: later trades don't belong to the tactic
  const from = points.findIndex((point) => point.balance >= final);
  const cut = points[from].index;
  const line = moves.slice(shownFrom, cut + 1);
  const result = (motif: Motif): Tactic => ({ motif, line: line.map((move) => move.san), firstPly: index + shownFrom });

  const swing = final - materialBalance(new Chess(fen), side);
  const promotes = line.some((move) => move.color === side && move.promotion);
  if (swing < MIN_MATERIAL) return null;

  // The piece won: pieces of equal value taken by both sides cancel (from the line's start, so the move
  // before the shown part counts), the most valuable one left, worth more than any given for it
  const won: PieceSymbol[] = [];
  const lost: PieceSymbol[] = [];
  for (const move of moves.slice(0, cut + 1)) {
    if (move.captured) (move.color === side ? won : lost).push(move.captured);
  }
  const byValue = (a: PieceSymbol, b: PieceSymbol) => value(b) - value(a);
  won.sort(byValue);
  lost.sort(byValue);
  for (let i = won.length - 1; i >= 0; i--) {
    const match = lost.findIndex((piece) => value(piece) === value(won[i]));
    if (match >= 0) {
      lost.splice(match, 1);
      won.splice(i, 1);
    }
  }
  const top = won.length && (!lost.length || value(won[0]) > value(lost[0])) ? won[0] : null;
  // The decisive capture: the side's last capture of that piece in the shown line
  let decisive: Move | undefined;
  if (top) for (const move of line) if (move.color === side && move.captured && value(move.captured) === value(top)) decisive = move;
  if (!decisive) return promotes && line.length <= PIECE_PLIES ? result({ kind: 'promotion' }) : null;
  const target = decisive.captured!;
  const isPawn = target === 'p';
  if (line.length > (isPawn ? PAWN_PLIES : PIECE_PLIES)) return null;
  // A pawn falls by force: after the first move, only checks and captures until it is taken
  if (isPawn) {
    const own = line.filter((move) => move.color === side);
    const at = own.indexOf(decisive);
    if (own.some((move, i) => i > 0 && i < at && !move.captured && !move.san.includes('+'))) return null;
  }

  const first = line[0];
  if (decisive === first) {
    // Hanging: undefended where it stood, or taken by a cheaper piece; a defended piece taken by an equal
    // or bigger one falls for another reason (a defender removed, a second threat), not told here
    const defended = new Chess(first.before).attackers(first.to, other(side)).length > 0;
    return !defended || value(first.piece) < value(target) ? result({ kind: 'hanging', piece: target, square: first.to }) : null;
  }
  const motif = motifOf(first, decisive.to, target);
  if (motif) return result(motif);
  return promotes ? result({ kind: 'promotion' }) : null;
}

const DIRECTIONS: Record<'b' | 'r', [number, number][]> = {
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
};

const squareAt = (file: number, rank: number): Square | null =>
  file < 0 || file > 7 || rank < 0 || rank > 7 ? null : (`${'abcdefgh'[file]}${rank + 1}` as Square);
const coords = (square: Square): [number, number] => [square.charCodeAt(0) - 97, Number(square[1]) - 1];

function directionsOf(piece: PieceSymbol): [number, number][] {
  if (piece === 'b') return DIRECTIONS.b;
  if (piece === 'r') return DIRECTIONS.r;
  if (piece === 'q') return [...DIRECTIONS.b, ...DIRECTIONS.r];
  return [];
}

/** The pieces along a ray from `start` (not included), nearest first, up to `count` of them */
function along(chess: Chess, start: Square, [df, dr]: [number, number], count: number) {
  const found: { square: Square; color: Color; type: PieceSymbol }[] = [];
  let [file, rank] = coords(start);
  for (;;) {
    file += df;
    rank += dr;
    const square = squareAt(file, rank);
    if (!square) return found;
    const piece = chess.get(square);
    if (piece) {
      found.push({ square, ...piece });
      if (found.length === count) return found;
    }
  }
}

/** The motif of the side's first move `first`, by which the piece `target` on `targetSquare` falls later */
function motifOf(first: Move, targetSquare: Square, target: PieceSymbol): Motif | null {
  const chess = new Chess(first.after);
  const side = first.color;
  const enemy = other(side);
  const onSquare = chess.get(targetSquare);
  if (!onSquare || onSquare.color !== enemy || onSquare.type !== target) return null;
  const mover = (first.promotion ?? first.piece) as PieceSymbol;

  // A discovered check: a line piece behind the moved one now checks the king
  const discovered = uncovered(chess, first, side);
  const check = discovered.find((hit) => hit.target === 'k');
  if (check) return { kind: 'discovered', piece: check.piece, target: 'k', check: true };

  // A fork: the moved piece attacks two targets worth taking (the king, a more valuable or an undefended piece,
  // never a pawn)
  const targets: { square: Square; type: PieceSymbol }[] = [];
  for (const row of chess.board()) {
    for (const piece of row) {
      if (!piece || piece.color !== enemy) continue;
      if (!chess.attackers(piece.square, side).includes(first.to)) continue;
      if (piece.type === 'p') continue;
      if (piece.type === 'k' || value(piece.type) > value(mover) || chess.attackers(piece.square, enemy).length === 0) {
        targets.push({ square: piece.square, type: piece.type });
      }
    }
  }
  if (targets.length >= 2 && targets.some((t) => t.square === targetSquare)) {
    return { kind: 'fork', attacker: mover, targets: targets.map((t) => t.type).sort((a, b) => value(b) - value(a)) };
  }

  // A pin or a skewer along a line of the moved piece
  for (const direction of directionsOf(mover)) {
    const [front, back] = along(chess, first.to, direction, 2);
    if (!front || !back || front.color !== enemy || back.color !== enemy) continue;
    if (front.square === targetSquare && value(back.type) > value(front.type)) return { kind: 'pin', front: front.type, back: back.type };
    if (back.square === targetSquare && value(front.type) > value(back.type)) return { kind: 'skewer', front: front.type, back: back.type };
  }

  // A discovered attack on the piece that falls
  const hit = discovered.find((h) => h.square === targetSquare);
  if (hit) return { kind: 'discovered', piece: hit.piece, target: hit.target, check: false };
  return null;
}

/** Enemy pieces that the side's line pieces attack through the square the first move left */
function uncovered(chess: Chess, first: Move, side: Color) {
  const hits: { piece: PieceSymbol; target: PieceSymbol; square: Square }[] = [];
  const [ff, fr] = coords(first.from);
  for (const row of chess.board()) {
    for (const piece of row) {
      if (!piece || piece.color !== side || piece.square === first.to) continue;
      for (const [df, dr] of directionsOf(piece.type)) {
        // The vacated square must lie on this ray from the piece
        const [pf, pr] = coords(piece.square);
        const steps = Math.max(Math.abs(ff - pf), Math.abs(fr - pr));
        if (steps === 0 || pf + df * steps !== ff || pr + dr * steps !== fr) continue;
        const [next] = along(chess, piece.square, [df, dr], 1);
        if (!next || next.color === side) continue;
        // ...and come before the piece it now reaches
        const [nf, nr] = coords(next.square);
        if (Math.max(Math.abs(nf - pf), Math.abs(nr - pr)) <= steps) continue;
        hits.push({ piece: piece.type, target: next.type, square: next.square });
      }
    }
  }
  return hits;
}
