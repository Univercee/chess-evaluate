import type { Color, Move, PieceSymbol } from 'chess.js';

/** Pieces by value, cheapest first (a knight before a bishop, as the big sites show them) */
const ORDER: PieceSymbol[] = ['p', 'n', 'b', 'r', 'q'];

/**
 * The pieces each side has taken in these moves (the opponent's pieces, cheapest first). From the moves,
 * not from what is left on the board: a pawn that promoted wasn't taken, and a game from a set-up
 * position has no full set to compare with.
 */
export function capturedPieces(moves: Pick<Move, 'color' | 'captured'>[]): Record<Color, PieceSymbol[]> {
  const taken: Record<Color, PieceSymbol[]> = { w: [], b: [] };
  for (const move of moves) if (move.captured) taken[move.color].push(move.captured);
  for (const pieces of Object.values(taken)) pieces.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  return taken;
}

/** Runs of the same piece, in order: [['p', 3], ['n', 1]] */
export function pieceGroups(pieces: PieceSymbol[]): [PieceSymbol, number][] {
  const groups: [PieceSymbol, number][] = [];
  for (const piece of pieces) {
    const last = groups[groups.length - 1];
    if (last && last[0] === piece) last[1]++;
    else groups.push([piece, 1]);
  }
  return groups;
}
