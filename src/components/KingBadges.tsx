import { useId } from 'react';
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

/** Disc gradients, in the style of the move-class icons (MoveIcon): highlight, body, rim */
const PALETTES: Record<Kind, { light: string; body: string; dark: string }> = {
  win: { light: '#8be08f', body: '#4fb35a', dark: '#1f6a2a' },
  loss: { light: '#f07a72', body: '#d23b35', dark: '#6e1512' },
  draw: { light: '#d3d8e2', body: '#9ca3af', dark: '#4b5260' },
};

const CREAM = '#fbf1dc';

/** Symbol stroke settings shared by the line-drawn symbols */
const STROKE = { fill: 'none', stroke: 'currentColor', strokeWidth: 9, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** The symbol on a badge, drawn in a 100 x 100 box centered on 0 */
function ResultSymbol({ kind, termination }: { kind: Kind; termination: Termination }) {
  if (kind === 'win') {
    // Crown: band with three points
    return <path d="M-28 16 L-32 -20 L-14 -2 L0 -26 L14 -2 L32 -20 L28 16 Z M-28 24 H28" {...STROKE} strokeWidth={7} fill="currentColor" />;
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
      // Clock face with hands
      return (
        <g {...STROKE} strokeWidth={8}>
          <circle r="25" />
          <path d="M0 -13 V0 L10 8" />
        </g>
      );
    case 'resignation':
      // Flag on a pole
      return (
        <>
          <path d="M-18 28 V-26" {...STROKE} />
          <path d="M-16 -26 C-4 -32 6 -18 22 -24 V2 C6 8 -4 -6 -16 0 Z" fill="currentColor" />
        </>
      );
    case 'abandoned':
      // Leaving: an open box with an arrow going out
      return (
        <g {...STROKE} strokeWidth={8}>
          <path d="M2 -24 H-24 V24 H2" />
          <path d="M-6 0 H26 M14 -12 L26 0 L14 12" />
        </g>
      );
    default:
      // Lost otherwise: a cross
      return <path d="M-19 -19 L19 19 M19 -19 L-19 19" {...STROKE} strokeWidth={11} />;
  }
}

/** Round result badge: a shaded disc in the result's color with a cream symbol */
export function ResultIcon({ kind, termination, size }: { kind: Kind; termination: Termination; size: number }) {
  const id = useId().replace(/:/g, '');
  const p = PALETTES[kind];
  return (
    <svg viewBox="-56 -56 112 112" width={size} height={size} aria-hidden style={{ color: CREAM, overflow: 'visible' }}>
      <defs>
        <radialGradient id={`${id}-disc`} cx="0.38" cy="0.32" r="0.75">
          <stop offset="0" stopColor={p.light} />
          <stop offset="0.55" stopColor={p.body} />
          <stop offset="1" stopColor={p.dark} />
        </radialGradient>
      </defs>
      {/* Soft shadow so the badge stands off the board */}
      <circle r="54" fill="#000" opacity="0.35" />
      <circle r="50" fill={`url(#${id}-disc)`} />
      <circle r="48.5" fill="none" stroke={p.light} strokeOpacity="0.45" strokeWidth="3" />
      <circle r="50" fill="none" stroke={p.dark} strokeWidth="2" />
      <g transform="translate(0 2.5)" color="#000" fill="#000" opacity="0.35">
        <ResultSymbol kind={kind} termination={termination} />
      </g>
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
        const kind: Kind = outcome.winner === null ? 'draw' : outcome.winner === color ? 'win' : 'loss';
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
        // Top-left corner of the square (the move-class badge uses the top-right), kept inside the board
        const left = Math.max(file * square - size * 0.35, 0);
        const top = Math.max((8 - rank) * square - size * 0.35, 0);

        return (
          <span
            key={color}
            role="img"
            aria-label={label}
            title={label}
            className="absolute z-10 pointer-events-auto"
            style={{ left, top, width: size, height: size }}
          >
            <ResultIcon kind={kind} termination={outcome.termination} size={size} />
          </span>
        );
      })}
    </>
  );
}
