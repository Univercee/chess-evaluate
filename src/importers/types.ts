export type Platform = 'chesscom' | 'lichess';

/** A month of a player's games */
export interface Archive {
  year: number;
  /** 1-12 */
  month: number;
}

export interface ImportedPlayer {
  /** Missing for computer opponents */
  username?: string;
  /** Display name when there is no username, e.g. "Stockfish level 3" */
  name?: string;
  rating?: number;
}

/** How a game ended */
export type Termination =
  | 'checkmate'
  | 'resignation'
  | 'timeout'
  | 'agreement'
  | 'repetition'
  | 'stalemate'
  | 'insufficient'
  | 'fiftyMoves'
  | 'abandoned'
  | 'other';

export interface OpeningInfo {
  eco?: string;
  /** Full name, e.g. "Sicilian Defense: Najdorf Variation" */
  name?: string;
  /** Opening family for grouping, e.g. "Sicilian Defense" */
  family?: string;
}

/** Game normalized across platforms */
export interface ImportedGameData {
  /** "local": played in this app (Play screen) */
  platform: Platform | 'local';
  pgn: string;
  white: ImportedPlayer;
  black: ImportedPlayer;
  /** bullet / blitz / rapid / daily / classical… */
  timeClass?: string;
  /** Milliseconds since epoch */
  endTime?: number;
  /** Winning side; null for a draw; undefined when unknown */
  winner?: 'w' | 'b' | null;
  termination?: Termination;
  opening?: OpeningInfo;
  /** e.g. "180+2" */
  timeControl?: string;
}

export interface GamesPage {
  games: ImportedGameData[];
  /** Pass back to fetch the next (older) page of the same month; absent when complete */
  cursor?: number;
}

export interface GameSource {
  platform: Platform;
  label: string;
  /** Resolves the canonical username and the months with games, newest first */
  fetchArchives(username: string): Promise<{ username: string; archives: Archive[] }>;
  fetchGames(username: string, archive: Archive, cursor?: number): Promise<GamesPage>;
}

/** Thrown when the player does not exist, so the UI can show a specific message */
export class UserNotFoundError extends Error {}

/** Thrown when the platform rate-limits us (HTTP 429); Lichess asks to wait a full minute */
export class RateLimitError extends Error {}
