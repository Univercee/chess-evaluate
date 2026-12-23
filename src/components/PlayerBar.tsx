import { useEffect, useState } from 'react';
import { Color, PieceSymbol } from 'chess.js';
import { Link } from 'react-router';
import { getLanguage, t } from '../i18n';
import { OpeningInfo, Platform } from '../importers/types';
import { openingName } from '../openings/names';
import type { OpenLineState } from '../openings/OpeningsScreen';
import { withLang } from '../routing';
import { pieceGroups } from '../capturedPieces';
import { SmallPieceIcon, pieceName } from './PieceIcon';

export interface PlayerInfo {
  color: Color;
  username?: string;
  rating?: number;
  /** Platform the username belongs to; avatars are only available from Chess.com */
  platform?: Platform;
}

interface PlayerBarProps {
  player: PlayerInfo;
  /** The opening this side played (analysis screen) */
  opening?: OpeningInfo;
  /** The moves that reach it: its name opens them on the openings screen */
  openingLine?: string[];
  /** Time left on the player's clock (imported games that record it) */
  clock?: string | null;
  /** The player is to move: the clock is highlighted */
  isActive?: boolean;
  /** The opponent's pieces this player has taken, cheapest first (capturedPieces); none: no row for them */
  captured?: PieceSymbol[];
}

/** Captured pieces' size */
const CAPTURED_SIZE = 18;
/** How far the same piece repeated overlaps the one before it */
const CAPTURED_OVERLAP = 11;
/** How far a group of other pieces moves in, over the pictures' empty sides (they leave ~4px each) */
const CAPTURED_GROUP_PULL = 2;

/** The pieces a player took, under their name: by value, the same pieces overlapping, groups apart */
function CapturedPieces({ pieces, color, className = '' }: { pieces: PieceSymbol[]; color: Color; className?: string }) {
  const label = pieces.length > 0 ? `${t('player.captured')}: ${pieces.map(pieceName).join(', ')}` : undefined;
  return (
    // Its height stays without captures, so the row doesn't grow with the first one
    <div className={`flex items-center h-[18px] ${className}`} role={label ? 'img' : undefined} aria-label={label} title={label} data-captured={color === 'w' ? 'b' : 'w'}>
      {pieceGroups(pieces).map(([piece, count], group) => (
        <span key={piece} className="flex" style={group > 0 ? { marginLeft: -CAPTURED_GROUP_PULL } : undefined}>
          {Array.from({ length: count }, (_, i) => (
            // A king is never taken
            <SmallPieceIcon key={i} piece={piece as Exclude<PieceSymbol, 'k'>} color={color} size={CAPTURED_SIZE} style={i > 0 ? { marginLeft: -CAPTURED_OVERLAP } : undefined} />
          ))}
        </span>
      ))}
    </div>
  );
}

// Avatar URLs by username; null means the player has no avatar or the request failed
const avatarCache = new Map<string, string | null>();

/**
 * Fetch a chess.com player's avatar from https://api.chess.com/pub/player/{username}
 */
export function useChessComAvatar(username?: string) {
  const [avatar, setAvatar] = useState<string | null>(
    username ? avatarCache.get(username.toLowerCase()) ?? null : null
  );

  useEffect(() => {
    if (!username) {
      setAvatar(null);
      return;
    }

    const key = username.toLowerCase();
    if (avatarCache.has(key)) {
      setAvatar(avatarCache.get(key)!);
      return;
    }

    let cancelled = false;
    setAvatar(null);
    fetch(`https://api.chess.com/pub/player/${encodeURIComponent(key)}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => typeof data?.avatar === 'string' ? data.avatar : null)
      .catch(() => null)
      .then((url) => {
        avatarCache.set(key, url);
        if (!cancelled) setAvatar(url);
      });

    return () => {
      cancelled = true;
    };
  }, [username]);

  return avatar;
}

/**
 * Player row shown above/below the board: avatar, name and rating, then the opening and the clock.
 * Without an avatar (no game, Lichess, computer, the Play screen) it shows the piece color instead.
 */
export function PlayerBar({ player, opening, openingLine = [], clock, isActive = false, captured }: PlayerBarProps) {
  const avatar = useChessComAvatar(player.platform === 'chesscom' ? player.username : undefined);
  const [failedAvatar, setFailedAvatar] = useState<string | null>(null);
  const name = player.username ?? t(player.color === 'w' ? 'player.white' : 'player.black');
  const showAvatar = avatar && avatar !== failedAvatar;

  return (
    <div className="flex items-center gap-2 min-w-0">
      {showAvatar ? (
        <img
          src={avatar}
          alt={name}
          onError={() => setFailedAvatar(avatar)}
          className="w-8 h-8 rounded-md object-cover shrink-0 bg-gray-700"
        />
      ) : (
        <div
          className={`w-8 h-8 rounded-md shrink-0 border border-gray-600 ${
            player.color === 'w' ? 'bg-gray-100' : 'bg-gray-950 ring-1 ring-gray-500'
          }`}
        />
      )}
      {/* Two lines of the same height whatever they hold, so the board never moves: the name, the rating
          and the opening, then the pieces taken. On phones, where the clock leaves no room beside the
          name, the opening follows the pieces on the second line (`order`; the line breaks at `basis-full`) */}
      <div className="flex-1 min-w-0 flex flex-wrap items-center gap-x-2">
        <span className={`order-1 min-w-0 max-w-[calc(100%-4rem)] truncate text-white font-semibold max-sm:leading-[18px] ${opening?.name ? 'max-sm:text-sm' : ''}`}>{name}</span>
        {player.rating !== undefined && <span className={`order-2 text-gray-400 text-sm shrink-0 max-sm:leading-[18px] ${opening?.name ? 'max-sm:text-xs' : ''}`}>({player.rating})</span>}
        {opening?.name && (
          <div
            data-opening={player.color}
            title={`${t('profile.opening')}: ${openingName(opening.name, getLanguage())}${opening.eco ? ` (${opening.eco})` : ''}`}
            className={`order-3 min-w-0 flex-1 text-xs leading-[14px] sm:leading-4 text-gray-400 ${captured ? 'max-sm:order-6' : 'max-sm:basis-full'}`}
          >
            {/* As wide as the name, and taller than its text for a finger */}
            <Link
              to={withLang('/openings')}
              state={{ openLine: openingLine } satisfies OpenLineState}
              className="block w-fit max-w-full py-1.5 -my-1.5 rounded underline decoration-gray-600 underline-offset-2 hover:text-glow hover:decoration-glow transition-colors"
            >
              <span className="block truncate">{openingName(opening.name, getLanguage())}</span>
            </Link>
          </div>
        )}
        {captured && (
          <>
            <span className="order-4 basis-full h-0" aria-hidden />
            <CapturedPieces pieces={captured} color={player.color === 'w' ? 'b' : 'w'} className="order-5 shrink-0" />
          </>
        )}
      </div>
      {clock && (
        <span
          className={`ml-auto shrink-0 px-2 py-0.5 rounded font-mono tabular-nums text-sm ${
            isActive ? 'bg-gray-100 text-gray-900' : 'bg-gray-700 text-gray-300'
          }`}
        >
          {clock}
        </span>
      )}
    </div>
  );
}
