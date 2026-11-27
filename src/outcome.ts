import { Color } from 'chess.js';
import { GameResult } from './gameResult';
import { Termination } from './importers/types';

/** How a game ended: the winner (null for a draw) and why */
export interface GameOutcome {
  winner: Color | null;
  termination: Termination;
}

/** Outcome of a position that ended the game on the board (mate, stalemate, draw rules) */
export function outcomeFromResult(result: GameResult): GameOutcome {
  switch (result.message) {
    case 'result.whiteWins':
      return { winner: 'w', termination: 'checkmate' };
    case 'result.blackWins':
      return { winner: 'b', termination: 'checkmate' };
    case 'result.stalemate':
      return { winner: null, termination: 'stalemate' };
    case 'result.insufficient':
      return { winner: null, termination: 'insufficient' };
    case 'result.threefold':
      return { winner: null, termination: 'repetition' };
    case 'result.fiftyMoves':
      return { winner: null, termination: 'fiftyMoves' };
    default:
      return { winner: result.score === '1-0' ? 'w' : result.score === '0-1' ? 'b' : null, termination: 'other' };
  }
}

/** How a game ended according to a PGN Termination header (wording differs between sites) */
export function terminationFromHeader(header: string | undefined): Termination | undefined {
  if (!header) return undefined;
  const text = header.toLowerCase();
  if (text.includes('time')) return 'timeout';
  if (text.includes('resign')) return 'resignation';
  if (text.includes('checkmate')) return 'checkmate';
  if (text.includes('abandon')) return 'abandoned';
  if (text.includes('stalemate')) return 'stalemate';
  if (text.includes('repetition')) return 'repetition';
  if (text.includes('insufficient')) return 'insufficient';
  if (text.includes('agree')) return 'agreement';
  if (text.includes('50')) return 'fiftyMoves';
  return undefined;
}
