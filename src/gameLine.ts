import { Chess, Move } from 'chess.js';

/**
 * A line of moves with every position along it, played once. Showing a position is then a lookup:
 * replaying the game from its start on every step took chess.js tens of milliseconds late in a long
 * game, four times that on a phone, and dragging along the evaluation graph did it every frame.
 */
export interface GameLine {
  /** Position after each ply; 0 is the start */
  fens: string[];
  /** moves[i] leads from fens[i] to fens[i + 1] */
  moves: Move[];
  /** The SAN the line was built from (as given, not chess.js's own spelling) */
  sans: string[];
}

/** The line cut after `plies` moves, with more moves (SAN) played from there; throws on an illegal one */
export function continueLine(line: GameLine, plies: number, sans: string[]): GameLine {
  const fens = line.fens.slice(0, plies + 1);
  const moves = line.moves.slice(0, plies);
  if (sans.length > 0) {
    const chess = new Chess(fens[plies]);
    for (const san of sans) {
      const move = chess.move(san);
      moves.push(move);
      fens.push(move.after);
    }
  }
  return { fens, moves, sans: [...line.sans.slice(0, plies), ...sans] };
}

/** Plays a game; `previous` (from the same start) lends the moves both begin with */
export function buildLine(sans: string[], startFen?: string, previous?: GameLine): GameLine {
  const start = new Chess(startFen).fen();
  let shared = 0;
  if (previous?.fens[0] === start) {
    while (shared < sans.length && previous.sans[shared] === sans[shared]) shared++;
  }
  const base = previous && shared > 0 ? previous : { fens: [start], moves: [], sans: [] };
  return continueLine(base, shared, sans.slice(shared));
}

/**
 * The UCI position of a game's ply: from the start with the moves played, not as a bare FEN, so the
 * engine knows earlier positions and sees draws by repetition
 */
export function positionCommand(startFen: string | undefined, ucis: string[]): string {
  const start = startFen ? `fen ${startFen}` : 'startpos';
  return ucis.length ? `position ${start} moves ${ucis.join(' ')}` : `position ${start}`;
}

/** The UCI position after `ply` moves of the line, with its history (positionCommand) */
export function linePosition(line: GameLine, ply: number): string {
  return positionCommand(line.fens[0], line.moves.slice(0, ply).map((move) => move.lan));
}

/** A position's identity for repetition: the FEN without its move counters */
const repetitionKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

/** Whether the position after `ply` moves has occurred three times by then (a FEN alone can't tell) */
export function isThreefold(line: GameLine, ply: number): boolean {
  const key = repetitionKey(line.fens[ply]);
  let count = 0;
  for (let i = 0; i <= ply; i++) if (repetitionKey(line.fens[i]) === key) count++;
  return count >= 3;
}
