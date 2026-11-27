import { Chess } from 'chess.js';
import type { PlayerInfo } from '../components/PlayerBar';
import { GameClocks, parseClocks } from './clocks';
import { ImportedGameData, ImportedPlayer } from './types';
import { GameOutcome } from '../outcome';

export interface ImportedPlayers {
  white: PlayerInfo;
  black: PlayerInfo;
}

export interface PreparedGame {
  /** Starting position of the game (the moves aren't played) */
  game: Chess;
  /** FEN of the starting position when it isn't the standard one (PGN FEN header) */
  startFen?: string;
  /** Moves (SAN) */
  moves: string[];
  players: ImportedPlayers;
  /** Color played by the searched player (to show the board from their side), null if absent */
  perspective: 'w' | 'b' | null;
  clocks: GameClocks | null;
  /** How the game ended, when known (it may end without a mate on the board: time, resignation…) */
  outcome?: GameOutcome;
}

/** Color of a player in a game, compared case-insensitively ("hikaru" searched, "Hikaru" in the game) */
export function playerColor(game: ImportedGameData, username: string): 'w' | 'b' | null {
  const name = username.toLowerCase();
  if (game.white.username?.toLowerCase() === name) return 'w';
  if (game.black.username?.toLowerCase() === name) return 'b';
  return null;
}

/** Everything the analysis screen needs to show an imported game; throws on an unreadable PGN */
export function prepareImportedGame(gameData: ImportedGameData, searchedPlayer: string): PreparedGame {
  const loaded = new Chess();
  loaded.loadPgn(gameData.pgn);
  const moves = loaded.history();
  const startFen = loaded.getHeaders().FEN || undefined;
  const game = new Chess(startFen);

  // Player names and ratings come from the game's white/black data
  const toInfo = (player: ImportedPlayer, color: 'w' | 'b'): PlayerInfo => ({
    color,
    username: player.username ?? player.name,
    rating: player.rating,
    platform: player.username && gameData.platform !== 'local' ? gameData.platform : undefined,
  });

  return {
    game,
    startFen,
    moves,
    players: { white: toInfo(gameData.white, 'w'), black: toInfo(gameData.black, 'b') },
    perspective: playerColor(gameData, searchedPlayer),
    clocks: parseClocks(gameData.pgn),
    outcome:
      gameData.winner === undefined
        ? undefined
        : { winner: gameData.winner, termination: gameData.termination ?? (gameData.winner === null ? 'agreement' : 'other') },
  };
}
