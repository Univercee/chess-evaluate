import type { Move } from 'chess.js';
import type { MoveClass } from '../review/evaluation';
import type { MoveAction, MoveFxContext } from './types';

/** What a chess.js move does besides moving: from its flags and its SAN's check/mate suffix */
export function moveActions(move: Pick<Move, 'flags' | 'san'>): MoveAction[] {
  const actions: MoveAction[] = [];
  if (move.flags.includes('c') || move.flags.includes('e')) actions.push('capture');
  if (move.flags.includes('e')) actions.push('enPassant');
  if (move.flags.includes('k') || move.flags.includes('q')) actions.push('castle');
  if (move.flags.includes('p')) actions.push('promotion');
  if (move.san.endsWith('#')) actions.push('mate');
  else if (move.san.endsWith('+')) actions.push('check');
  return actions;
}

/** The effects' view of a move shown on a board */
export function moveFxContext(
  move: Pick<Move, 'from' | 'to' | 'piece' | 'color' | 'flags' | 'san'> & { after?: string },
  moveClass: MoveClass | null | undefined,
  board: Pick<MoveFxContext, 'boardWidth' | 'flipped' | 'runKey' | 'intensity'>
): MoveFxContext {
  return {
    from: move.from,
    to: move.to,
    piece: move.piece,
    color: move.color,
    actions: moveActions(move),
    after: move.after,
    moveClass: moveClass ?? null,
    ...board,
  };
}
