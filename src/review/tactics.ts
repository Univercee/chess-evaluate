import { Chess, Color, Move, PieceSymbol, Square } from 'chess.js';
import { materialBalance, PIECE_VALUES, playUci } from './classify';

/**
 * Tactics in an engine line: the motif that makes the line win, found on the board and checked against
 * the line itself, so a comment states only what the line shows. A line wins when its first side comes
 * out ahead in material at the line's last quiet point (no capture follows), soon enough to be forced;
 * the motif is then read off that side's moves: a mate (from the engine's score), a piece left hanging
 * or won in an exchange on its square, a fork, a pin, a skewer, a discovered attack or check, or a pawn promoting. A line that wins
 * but by none of them has no tactic: the comment then says only that the position got worse or better.
 */

export type Motif =
  /** Mate in `moves` moves of the line's side */
  | { kind: 'mate'; moves: number }
  /** The line's first move takes a piece that is undefended, or with a cheaper piece */
  | { kind: 'hanging'; piece: PieceSymbol; square: Square }
  /** The line's first move takes a defended piece, and the exchange on its square wins: too few defenders */
  | { kind: 'underdefended'; piece: PieceSymbol; square: Square }
  /** The first move's piece attacks two or more targets at once (most valuable first), one of them falls */
  | { kind: 'fork'; attacker: PieceSymbol; targets: PieceSymbol[] }
  /** The first move's piece attacks `front`, which can't leave without exposing `back`; `front` falls */
  | { kind: 'pin'; front: PieceSymbol; back: PieceSymbol }
  /** The first move's piece attacks `front`, which has to move away and leave `back` behind it to fall */
  | { kind: 'skewer'; front: PieceSymbol; back: PieceSymbol }
  /** The first move uncovers a line piece of its side, which then checks the king or attacks the piece that falls */
  | { kind: 'discovered'; piece: PieceSymbol; target: PieceSymbol; check: boolean }
  /** A pawn of the line's side promotes */
  | { kind: 'promotion' }
  /** A piece (not a pawn) won by force, by no motif named here (a quiet move preparing it, say) */
  | { kind: 'material'; piece: PieceSymbol; square: Square };

export interface Tactic {
  motif: Motif;
  /** The line's moves (SAN) from its side's first move to where the gain is reached */
  line: string[];
  /** Index of the line's first shown move in the game's move list (0-based), for move numbers */
  firstPly: number;
  /** Index in `line` of the move that makes the motif, when it isn't the first */
  at?: number;
  /** The piece the line's first move offers, declined in the engine's line: the motif comes if it is taken */
  sacrifice?: PieceSymbol;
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
  const result = (shown: Move[], motif: Motif, at = 0): Tactic => ({
    motif,
    line: shown.map((move) => move.san),
    firstPly: index + shownFrom,
    ...(at ? { at } : {}),
  });

  const swing = final - materialBalance(new Chess(fen), side);
  const promotes = line.some((move) => move.color === side && move.promotion);
  if (swing < MIN_MATERIAL) return null;

  // The piece won: pieces of equal value taken by both sides cancel (from the line's start, so the move
  // before the shown part counts), the most valuable one left, worth more than any given for it
  const { won, lost } = netCaptures(moves.slice(0, cut + 1), side);
  const top = won.length && (!lost.length || value(won[0]) > value(lost[0])) ? won[0] : null;
  if (!top) return promotes && line.length <= PIECE_PLIES ? result(line, { kind: 'promotion' }) : null;

  // The capture that wins it: the side's first capture of a piece of that value with a motif behind it
  let plain: Move[] | null = null;
  for (let at = 0; at < line.length; at++) {
    const capture = line[at];
    if (capture.color !== side || !capture.captured || value(capture.captured) !== value(top)) continue;
    const target = capture.captured;
    const isPawn = target === 'p';
    if (at >= (isPawn ? PAWN_PLIES : PIECE_PLIES)) break;
    const shown = line.slice(0, at + 1);
    const own = shown.filter((move) => move.color === side);
    // A pawn falls by force: after the first move, only checks and captures until it is taken
    if (isPawn && own.some((move, i) => i > 0 && i < own.length - 1 && !move.captured && !move.san.includes('+'))) continue;
    if (at === 0) {
      // Taking back what the move before the shown part has just taken is an exchange, not a win, unless
      // the piece that took is worth more than what it took (a queen grabbing a pawn)
      const before = moves[shownFrom - 1];
      if (before?.captured && before.to === capture.to && value(target) <= value(before.captured)) continue;
      // Hanging: undefended where it stood, or taken by a cheaper piece; a defended piece taken by an equal
      // or bigger one falls for another reason (a defender removed, a second threat), not told here
      const defended = new Chess(capture.before).attackers(capture.to, other(side)).length > 0;
      if (!defended || value(capture.piece) < value(target)) return result(shown, { kind: 'hanging', piece: target, square: capture.to });
      // Too few defenders: the line's captures on that square, one after another (a recapture at least: a
      // defender that doesn't take back has another reason, not told here), leave the side ahead
      const exchange: Move[] = [];
      for (const move of line.slice(0, PIECE_PLIES)) {
        if (move.to !== capture.to || !move.captured) break;
        exchange.push(move);
      }
      const { won, lost } = netCaptures(exchange, side);
      const sum = (pieces: PieceSymbol[]) => pieces.reduce((total, piece) => total + value(piece), 0);
      if (exchange.length >= 2 && sum(won) - sum(lost) >= MIN_MATERIAL) return result(exchange, { kind: 'underdefended', piece: target, square: capture.to });
      continue;
    }
    // The motif: made by one of the side's moves before the capture, the earliest one found
    for (let i = 0; i < at; i++) {
      if (line[i].color !== side) continue;
      const motif = motifOf(line[i], capture.to, target);
      if (motif) return result(shown, motif, i);
    }
    if (!isPawn) plain ??= shown;
  }
  if (promotes && line.length <= PIECE_PLIES) return result(line, { kind: 'promotion' });
  // A piece won by force all the same: told plainly (a pawn won by no motif isn't worth a long line)
  if (plain) {
    const capture = plain[plain.length - 1];
    return result(plain, { kind: 'material', piece: capture.captured!, square: capture.to });
  }
  return null;
}

/**
 * Pieces of each side taken along `moves`, for `side` (won) and against it (lost), most valuable first:
 * pieces of equal value cancel, and a piece promoted along the line counts as the pawn it was
 */
export function netCaptures(moves: Move[], side: Color): { won: PieceSymbol[]; lost: PieceSymbol[] } {
  const promoted = new Set<Square>();
  const won: PieceSymbol[] = [];
  const lost: PieceSymbol[] = [];
  for (const move of moves) {
    if (move.captured) {
      (move.color === side ? won : lost).push(promoted.has(move.to) ? 'p' : move.captured);
      promoted.delete(move.to);
    }
    if (promoted.delete(move.from) || move.promotion) promoted.add(move.to);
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
  return { won, lost };
}

/**
 * A sacrifice the defender declined in the line: the side's move `ucis[shownFrom]` offers a piece, and
 * taking it runs into a fork with check by the side (the forking piece safe, every reply leaving a target
 * to take, worth more than all that was given). Null when the line takes the piece, or taking is safe.
 */
export function acceptedSacrifice(fen: string, ucis: string[], shownFrom: number, index: number): Tactic | null {
  const moves = playLine(fen, ucis.slice(0, shownFrom + 2));
  const first = moves[shownFrom];
  if (!first || first.piece === 'p' || first.piece === 'k' || first.promotion) return null;
  if (moves[shownFrom + 1]?.to === first.to) return null;
  const side = first.color;
  const board = new Chess(first.after);
  const takes = board.moves({ verbose: true }).filter((move) => move.to === first.to);
  if (!takes.length) return null;
  const given = value(first.piece) - (first.captured ? value(first.captured) : 0);
  let found: Tactic | null = null;
  // Every way of taking must run into it; the one told is the first found
  for (const take of takes) {
    const fork = forkWithCheck(take.after, side, given);
    if (!fork) return null;
    found ??= {
      motif: fork.motif,
      line: [first.san, take.san, fork.move.san],
      firstPly: index + shownFrom,
      at: 2,
      sacrifice: first.piece,
    };
  }
  return found;
}

/** A fork with check by `side` in `fen` that wins more than `given` (in pawns) whatever the reply */
function forkWithCheck(fen: string, side: Color, given: number): { move: Move; motif: Motif } | null {
  const chess = new Chess(fen);
  const enemy = other(side);
  for (const move of chess.moves({ verbose: true })) {
    if (!move.san.includes('+') || move.piece === 'k') continue;
    const after = new Chess(move.after);
    if (after.attackers(move.to, enemy).length) continue;
    const targets = forkTargets(after, move);
    if (targets.length < 2) continue;
    const motif: Motif = { kind: 'fork', attacker: move.piece, targets: targets.map((t) => t.type).sort((a, b) => value(b) - value(a)) };
    // Whatever the reply, a target other than the king can be taken by the forking piece, for a gain
    const gains = after.moves({ verbose: true }).map((reply) => {
      const next = new Chess(reply.after);
      let best = -Infinity;
      for (const take of next.moves({ verbose: true })) {
        if (take.from !== move.to || !take.captured || take.captured === 'k') continue;
        const lost = new Chess(take.after).attackers(take.to, enemy).length ? value(move.piece) : 0;
        best = Math.max(best, value(take.captured) - lost);
      }
      return best;
    });
    if (gains.length && Math.min(...gains) - given >= MIN_MATERIAL) return { move, motif };
  }
  return null;
}


/**
 * The position with the side to move passing (a null move): the opponent to move, no en passant. Null
 * when the side to move is in check (passing would leave the king to be taken) or chess.js refuses it.
 */
export function passTurn(fen: string): string | null {
  if (new Chess(fen).inCheck()) return null;
  const fields = fen.split(' ');
  fields[1] = fields[1] === 'w' ? 'b' : 'w';
  fields[3] = '-';
  const passed = fields.join(' ');
  try {
    new Chess(passed);
    return passed;
  } catch {
    return null;
  }
}

/**
 * Whether the opponent's tactic `allowed`, played by `reply` after a move from `fen`, was threatened
 * before the move: the same line wins the same way if the mover passes instead. Then the move didn't
 * create the tactic but failed to meet it.
 */
export function wasThreatened(fen: string, reply: string[], allowed: Tactic, index: number): boolean {
  const passed = passTurn(fen);
  if (!passed) return false;
  if (allowed.motif.kind === 'mate') {
    const plies = allowed.line.length;
    const moves = playLine(passed, reply.slice(0, plies));
    return moves.length === plies && new Chess(moves[plies - 1].after).isCheckmate();
  }
  const tactic = allowed.sacrifice ? acceptedSacrifice(passed, reply, 0, index) : findTactic(passed, reply, 0, index);
  return !!tactic && JSON.stringify(tactic.motif) === JSON.stringify(allowed.motif);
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

  // A fork: the moved piece attacks two targets worth taking
  const targets = forkTargets(chess, first);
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

/**
 * The targets worth taking that the piece moved by `first` attacks in `chess` (the position after it):
 * the king, a piece worth more than it or an undefended one, never a pawn
 */
function forkTargets(chess: Chess, first: Move): { square: Square; type: PieceSymbol }[] {
  const side = first.color;
  const enemy = other(side);
  const mover = (first.promotion ?? first.piece) as PieceSymbol;
  const targets: { square: Square; type: PieceSymbol }[] = [];
  for (const row of chess.board()) {
    for (const piece of row) {
      if (!piece || piece.color !== enemy || piece.type === 'p') continue;
      if (!chess.attackers(piece.square, side).includes(first.to)) continue;
      if (piece.type === 'k' || value(piece.type) > value(mover) || chess.attackers(piece.square, enemy).length === 0) {
        targets.push({ square: piece.square, type: piece.type });
      }
    }
  }
  return targets;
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
