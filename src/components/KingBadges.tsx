import { Chess, Color, Square } from 'chess.js';
import { Clock, Crown, Flag, Hash, LogOut, X } from 'lucide-react';
import { t, TranslationKey } from '../i18n';
import { Termination } from '../importers/types';
import { GameOutcome } from '../outcome';

const TERMINATION_KEYS: Record<Termination, TranslationKey> = {
  checkmate: 'termination.checkmate',
  resignation: 'termination.resignation',
  timeout: 'termination.timeout',
  agreement: 'termination.agreement',
  repetition: 'termination.repetition',
  stalemate: 'termination.stalemate',
  insufficient: 'termination.insufficient',
  fiftyMoves: 'termination.fiftyMoves',
  abandoned: 'termination.abandoned',
  other: 'termination.other',
};

/** Same semantic colors as the profile's win / draw / loss */
const COLORS = { win: '#81b64c', draw: '#9ca3af', loss: '#e05a52' };

/** Icon for the losing king: how the game was lost */
const LOSS_ICONS: Partial<Record<Termination, typeof X>> = {
  checkmate: Hash,
  timeout: Clock,
  resignation: Flag,
  abandoned: LogOut,
};

function kingSquare(board: Chess, color: Color): Square | null {
  for (const row of board.board()) {
    for (const piece of row) {
      if (piece?.type === 'k' && piece.color === color) return piece.square;
    }
  }
  return null;
}

interface KingBadgesProps {
  /** Position on the board */
  board: Chess;
  outcome: GameOutcome;
  boardWidth: number;
  /** Board seen from Black */
  flipped: boolean;
}

/**
 * Result badges on both kings once a game is over: a crown for the winner and the reason on the
 * loser (mate, time, resignation…), or "½" on both for a draw. Each badge sits on the top-left
 * corner of its king's square (clear of the move-class badge on the top-right), kept inside the
 * board, and names the result in its tooltip.
 */
export function KingBadges({ board, outcome, boardWidth, flipped }: KingBadgesProps) {
  const square = boardWidth / 8;
  const size = Math.max(18, Math.round(square * 0.4));
  const reason = t(TERMINATION_KEYS[outcome.termination]);

  return (
    <>
      {(['w', 'b'] as const).map((color) => {
        const at = kingSquare(board, color);
        if (!at) return null;
        const kind = outcome.winner === null ? 'draw' : outcome.winner === color ? 'win' : 'loss';
        const Icon = kind === 'win' ? Crown : kind === 'loss' ? LOSS_ICONS[outcome.termination] ?? X : null;
        const label = kind === 'win' ? `${t('profile.win')} · ${reason}` : kind === 'loss' ? `${t('profile.loss')} · ${reason}` : `${t('profile.draw')} · ${reason}`;

        // Column/row as displayed: a1 is bottom-left, or top-right when flipped
        const fileIndex = at.charCodeAt(0) - 97;
        const rankNumber = Number(at[1]);
        const file = flipped ? 7 - fileIndex : fileIndex;
        const rank = flipped ? 9 - rankNumber : rankNumber;
        // Top-left corner of the square (the move-class badge uses the top-right), kept inside the board
        const left = Math.max(file * square - size * 0.35, 0);
        const top = Math.max((8 - rank) * square - size * 0.35, 0);

        return (
          <span
            key={color}
            role="img"
            aria-label={label}
            title={label}
            className="absolute z-10 flex items-center justify-center rounded-full text-white font-bold shadow-md ring-2 ring-gray-900/60 pointer-events-auto"
            style={{ left, top, width: size, height: size, backgroundColor: COLORS[kind], fontSize: size * 0.55 }}
          >
            {Icon ? <Icon style={{ width: size * 0.6, height: size * 0.6 }} strokeWidth={2.5} /> : '½'}
          </span>
        );
      })}
    </>
  );
}
