import { Chess, Color, Square } from 'chess.js';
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

type Kind = 'win' | 'loss' | 'draw';

/** Overlay color of the king's square per result */
const SQUARE_COLORS: Record<Kind, string> = {
  win: 'rgba(79, 179, 90, 0.6)',
  loss: 'rgba(210, 59, 53, 0.6)',
  draw: 'rgba(156, 163, 175, 0.65)',
};

const CREAM = '#fbf1dc';

/** Line-drawn symbols share these stroke settings */
const STROKE = { fill: 'none', stroke: 'currentColor', strokeWidth: 9, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** The symbol on a badge, drawn in a 100 x 100 box centered on 0 */
function ResultSymbol({ kind, termination }: { kind: Kind; termination: Termination }) {
  if (kind === 'win') {
    // Crown: three points over a band
    return (
      <>
        <path d="M-27 10 L-31 -18 L-14 -4 L0 -26 L14 -4 L31 -18 L27 10 Z" {...STROKE} strokeWidth={6} />
        <path d="M-25 22 H25" {...STROKE} strokeWidth={8} />
      </>
    );
  }
  if (kind === 'draw') {
    // "½": a 1, a slash and a 2
    return (
      <g {...STROKE} strokeWidth={7}>
        <path d="M-27 -14 L-19 -22 V-2" />
        <path d="M18 -26 L-18 26" />
        <path d="M9 7 C11 -2 27 -2 27 7 C27 14 11 18 9 27 H28" />
      </g>
    );
  }
  switch (termination) {
    case 'checkmate':
      // "#"
      return <path d="M-9 -26 L-15 26 M13 -26 L7 26 M-25 -8 H27 M-27 10 H25" {...STROKE} />;
    case 'timeout':
      // Hourglass: frame bars and two glass bulbs, sand in the lower one
      return (
        <>
          <path d="M-20 -27 H20 M-20 27 H20" {...STROKE} strokeWidth={7} />
          <path d="M-14 -24 C-14 -8 -3 -5 -3 0 C-3 5 -14 8 -14 24 H14 C14 8 3 5 3 0 C3 -5 14 -8 14 -24 Z" {...STROKE} strokeWidth={5} />
          <path d="M-9 21 C-9 13 -2 10 0 6 C2 10 9 13 9 21 Z M-7 -18 H7 C5 -12 2 -9 0 -6 C-2 -9 -5 -12 -7 -18 Z" />
        </>
      );
    case 'resignation':
      // Flag on a pole
      return (
        <>
          <path d="M-18 28 V-26" {...STROKE} />
          <path d="M-16 -26 C-4 -32 6 -18 22 -24 V2 C6 8 -4 -6 -16 0 Z" />
        </>
      );
    case 'abandoned':
      // Back arrow: the player left
      return <path d="M-26 -6 L-6 -26 V-15 C14 -15 28 -2 24 24 C18 8 6 3 -6 3 V14 Z" strokeLinejoin="round" />;
    default:
      // Lost otherwise: a cross
      return <path d="M-19 -19 L19 19 M19 -19 L-19 19" {...STROKE} strokeWidth={11} />;
  }
}

/**
 * Result symbol alone (no disc), cream with a dark shadow so it reads over the colored square and
 * the king under it. `size` is the edge of the symbol's box.
 */
function ResultIcon({ kind, termination, size }: { kind: Kind; termination: Termination; size: number }) {
  return (
    <svg
      viewBox="-33 -33 66 66"
      width={size}
      height={size}
      aria-hidden
      style={{ color: CREAM, overflow: 'visible', filter: 'drop-shadow(0 1px 1.5px rgba(0,0,0,0.85)) drop-shadow(0 0 3px rgba(0,0,0,0.5))' }}
    >
      <g fill={CREAM}>
        <ResultSymbol kind={kind} termination={termination} />
      </g>
    </svg>
  );
}

function kingSquare(board: Chess, color: Color): Square | null {
  for (const row of board.board()) {
    for (const piece of row) {
      if (piece?.type === 'k' && piece.color === color) return piece.square;
    }
  }
  return null;
}

const kindFor = (outcome: GameOutcome, color: Color): Kind =>
  outcome.winner === null ? 'draw' : outcome.winner === color ? 'win' : 'loss';

/** Size of the result symbol, as a share of a square */
const ICON_SHARE = 0.6;

interface KingBadgesProps {
  /** Position on the board */
  board: Chess;
  outcome: GameOutcome;
  boardWidth: number;
  /** Board seen from Black */
  flipped: boolean;
}

/**
 * Result overlay on both kings once a game is over: each king's square is covered, over the king,
 * by its result color with the result symbol in the middle: a crown for the winner, the reason on
 * the loser (mate, time, resignation…), "½" on both for a draw. The tooltip names the result.
 * It sits under the move-class badge (z-10), which stays visible on a king's square.
 */
export function KingBadges({ board, outcome, boardWidth, flipped }: KingBadgesProps) {
  const square = boardWidth / 8;
  const iconSize = Math.round(square * ICON_SHARE);
  const reason = t(TERMINATION_KEYS[outcome.termination]);

  return (
    <>
      {(['w', 'b'] as const).map((color) => {
        const at = kingSquare(board, color);
        if (!at) return null;
        const kind = kindFor(outcome, color);
        const label =
          kind === 'win'
            ? `${t('profile.win')} · ${reason}`
            : kind === 'loss'
              ? `${t('profile.loss')} · ${reason}`
              : `${t('profile.draw')} · ${reason}`;

        // Column/row as displayed: a1 is bottom-left, or top-right when flipped
        const fileIndex = at.charCodeAt(0) - 97;
        const rankNumber = Number(at[1]);
        const file = flipped ? 7 - fileIndex : fileIndex;
        const rank = flipped ? 9 - rankNumber : rankNumber;

        return (
          <div
            key={color}
            role="img"
            aria-label={label}
            title={label}
            className="absolute z-[9] flex items-center justify-center"
            style={{
              left: file * square,
              top: (8 - rank) * square,
              width: square,
              height: square,
              background: SQUARE_COLORS[kind],
            }}
          >
            <span className="pointer-events-none flex">
              <ResultIcon kind={kind} termination={outcome.termination} size={iconSize} />
            </span>
          </div>
        );
      })}
    </>
  );
}
