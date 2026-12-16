import { useEffect, useState } from 'react';
import { Chess, Color, Square } from 'chess.js';
import { t, TranslationKey } from '../i18n';
import { Termination } from '../importers/types';
import { GameOutcome } from '../outcome';
import { badgeGeometry } from './BoardMoveBadge';
import { BOARD_ANIMATION_MS } from './boardConfig';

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

/** Tint of the king's square per result */
const SQUARE_COLORS: Record<Kind, string> = {
  win: 'rgba(79, 179, 90, 0.5)',
  loss: 'rgba(210, 59, 53, 0.5)',
  draw: 'rgba(156, 163, 175, 0.55)',
};

/** The badge's disc per result: highlight, body, rim (as the move icons' palettes) */
const DISCS: Record<Kind, [string, string, string]> = {
  win: ['#8be08f', '#4fb35a', '#1f6a2a'],
  loss: ['#f0806a', '#d23b35', '#6a1a10'],
  draw: ['#d3d8e2', '#9ca3af', '#4b5260'],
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
      // "#", tall and slightly slanted
      return <path d="M-6 -29 L-12.5 29 M12.5 -29 L6 29 M-21.5 -10 H24 M-24 10 H21.5" {...STROKE} strokeWidth={7} />;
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
      // A waving flag and, apart from it, its thin pole
      return (
        <g transform="rotate(8)">
          <path d="M-20 -30 V31" {...STROKE} strokeWidth={6.5} />
          <path d="M-11.5 -27 C-1 -33 8 -20 26 -26 L21 -11.5 L26 3 C8 9 -1 -4 -11.5 2 Z" />
        </g>
      );
    case 'abandoned':
      // Back arrow: the player left
      return <path d="M-26 -6 L-6 -26 V-15 C14 -15 28 -2 24 24 C18 8 6 3 -6 3 V14 Z" strokeLinejoin="round" />;
    default:
      // Lost otherwise: a cross
      return <path d="M-19 -19 L19 19 M19 -19 L-19 19" {...STROKE} strokeWidth={11} />;
  }
}

/** Result badge: the symbol, cream, on a shaded disc in the result's color */
function ResultIcon({ kind, termination, size }: { kind: Kind; termination: Termination; size: number }) {
  const [light, body, dark] = DISCS[kind];
  return (
    <span
      className="block rounded-full"
      style={{
        width: size,
        height: size,
        background: `radial-gradient(circle at 38% 32%, ${light}, ${body} 55%, ${dark})`,
        boxShadow: `0 0 0 1px ${dark}, 0 0 ${Math.round(size * 0.25)}px ${body}`,
      }}
    >
      <svg viewBox="-50 -50 100 100" width={size} height={size} aria-hidden className="block" style={{ color: CREAM }}>
        <g fill={CREAM}>
          <ResultSymbol kind={kind} termination={termination} />
        </g>
      </svg>
    </span>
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

/** Size of the badge, as a share of a square */
const ICON_SHARE = 0.62;
/** Length of the pop-up (kb-intro in index.css) */
const INTRO_MS = 220;
/** Length of the way out when `hideAfterMs` is given: the pop-up and the tint played backwards
 * (kb-outro, kb-tint-out in index.css; the tint's 250 ms is the longer) */
const OUTRO_MS = 250;
/** On the analysis board: how long the badges stay, after popping up, before fading out (705 ms) */
export const KING_BADGES_SHOWN_MS = Math.round(1.5 * (INTRO_MS + OUTRO_MS));

interface KingBadgesProps {
  /** Position on the board */
  board: Chess;
  outcome: GameOutcome;
  boardWidth: number;
  /** Board seen from Black */
  flipped: boolean;
  /** The badges pop up (otherwise they are just there) */
  animate: boolean;
  /** The piece is still on its way (nothing else was played before): start once it lands */
  afterSlide?: boolean;
  /** Fade out and go away this long after appearing (the analysis board); they stay otherwise */
  hideAfterMs?: number;
}

/**
 * Result badges on both kings once a game is over: a crown for the winner, the reason on the loser
 * (mate, time, resignation…), "½" on both for a draw; each king's square is tinted in its result color.
 * The badge pops up in the middle of the square, over the king, and stays there (or, with
 * `hideAfterMs`, fades out after a while: the analysis board, where the position stays in view); after
 * a jump or when looking back it is simply there. The tooltip names the result. Remount it (change its
 * key) for another game's end, or to show it again.
 */
export function KingBadges({ board, outcome, boardWidth, flipped, animate, afterSlide = false, hideAfterMs }: KingBadgesProps) {
  // Decided when the badges appear; off once played, so coming back to the screen doesn't replay it
  const [intro, setIntro] = useState(animate);
  const [delayMs] = useState(afterSlide ? BOARD_ANIMATION_MS : 0);
  const animationDelay = `${delayMs}ms`;
  const reason = t(TERMINATION_KEYS[outcome.termination]);

  // Going away: the pop-up played backwards (transform and opacity, the compositor's), then gone
  const [phase, setPhase] = useState<'shown' | 'leaving' | 'gone'>('shown');
  useEffect(() => {
    if (hideAfterMs === undefined) return;
    const fadeAt = delayMs + (animate ? INTRO_MS : 0) + hideAfterMs;
    const fade = setTimeout(() => setPhase('leaving'), fadeAt);
    const gone = setTimeout(() => setPhase('gone'), fadeAt + OUTRO_MS);
    return () => {
      clearTimeout(fade);
      clearTimeout(gone);
    };
    // Timed from when the badges appear (mount)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (phase === 'gone') return null;
  const leaving = phase === 'leaving';
  // The intro's delay (the piece's slide) is not the way out's
  const delay = leaving ? undefined : animationDelay;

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
        const { cell, squareLeft, squareTop } = badgeGeometry(at, boardWidth, flipped);
        const size = Math.round(cell * ICON_SHARE);

        return (
          <div key={color} className="contents">
            <div
              role="img"
              aria-label={label}
              title={label}
              className={`absolute z-[7] pointer-events-none ${leaving ? 'kb-tint-out' : intro ? 'kb-tint' : ''}`}
              style={{ left: squareLeft, top: squareTop, width: cell, height: cell, background: SQUARE_COLORS[kind], animationDelay: delay }}
            />
            <div
              className={`absolute z-[9] pointer-events-none ${leaving ? 'kb-outro' : intro ? 'kb-intro' : ''}`}
              style={{ left: squareLeft + (cell - size) / 2, top: squareTop + (cell - size) / 2, animationDelay: delay }}
              onAnimationEnd={() => setIntro(false)}
            >
              <ResultIcon kind={kind} termination={outcome.termination} size={size} />
            </div>
          </div>
        );
      })}
    </>
  );
}
