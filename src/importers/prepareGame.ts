import { Chess } from 'chess.js';
import type { PlayerInfo } from '../components/PlayerBar';
import { GameClocks, parseClocks } from './clocks';
import { ImportedGameData, ImportedPlayer } from './types';

export interface ImportedPlayers {
  white: PlayerInfo;
  black: PlayerInfo;
}

export interface PreparedGame {
  game: Chess;
  /** Moves (SAN) */
  moves: string[];
  players: ImportedPlayers;
  /** Color played by the searched player (to show the board from their side), null if absent */
  perspective: 'w' | 'b' | null;
  clocks: GameClocks | null;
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
  const game = new Chess();
  game.loadPgn(gameData.pgn);
  const moves = game.history();
  game.reset();

  // Player names and ratings come from the game's white/black data
  const toInfo = (player: ImportedPlayer, color: 'w' | 'b'): PlayerInfo => ({
    color,
    username: player.username ?? player.name,
    rating: player.rating,
    platform: player.username && gameData.platform !== 'local' ? gameData.platform : undefined,
  });

  return {
    game,
    moves,
    players: { white: toInfo(gameData.white, 'w'), black: toInfo(gameData.black, 'b') },
    perspective: playerColor(gameData, searchedPlayer),
    clocks: parseClocks(gameData.pgn),
  };
}
