import type { GameOutcome } from '../outcome';
import type { MoveClass, PositionEval } from './evaluation';
import type { MascotReaction } from './mascot';

/**
 * The review server (chess-evaluate-backend, a private repository, behind the site's nginx at
 * `<base>api/`): it gets a game with the engine lines the browser found and gives back the review: the
 * move classes, the comments in every language, Shade's reactions and the accuracy.
 */
const API = `${import.meta.env.BASE_URL}api/review`;

export interface ReviewRequest {
  startFen?: string;
  /** The game's moves (SAN) */
  moves: string[];
  /** The engine's lines per position (index = ply), finished positions scored */
  evals: PositionEval[];
  /** Per move: the position after it is opening theory; null without the tables */
  inBook: boolean[] | null;
  outcome?: GameOutcome;
  ratings?: { w?: number; b?: number };
}

/** Shade's reaction to a move, for each side the player may be, standing or lying as a puddle */
export type MoveReactions = Record<'w' | 'b', { plain: MascotReaction; puddle: MascotReaction }>;

export interface SideSummary {
  accuracy: number | null;
  rating: number | null;
}

/** A line a move's comment tells about: SAN moves from the game's position after `ply` moves */
export interface CommentLine {
  ply: number;
  moves: string[];
}

export interface ReviewResponse {
  /** The version of the server's rules: cached reviews of another one are dropped */
  version: number;
  classes: (MoveClass | null)[];
  losses: (number | null)[];
  bestMoves: ({ uci: string; san: string } | null)[];
  comments: (Record<'en' | 'ru' | 'zh', string> | null)[];
  /** Per move: the lines its comment tells about; a server older than them gives none */
  lines?: CommentLine[][];
  bestInComment: boolean[];
  reactions: MoveReactions[];
  sides: { w: SideSummary; b: SideSummary };
}

export async function requestReview(request: ReviewRequest, signal?: AbortSignal): Promise<ReviewResponse> {
  const response = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request), signal });
  // A server restarting (a deploy) or busy may answer the same request a moment later; a refused or
  // unexpected one would not
  if (!response.ok) throw new ReviewError(`review ${response.status}`, response.status >= 500 || response.status === 429);
  const body = await response.json();
  if (!isReviewResponse(body, request.moves.length)) throw new ReviewError('review: unexpected answer', false);
  return body;
}

/** A failed review request, and whether sending it again may help (a network error may: `fetch`'s
 *  own TypeError) */
export class ReviewError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean
  ) {
    super(message);
  }
}

export const isRetryable = (error: unknown) => (error instanceof ReviewError ? error.retryable : error instanceof TypeError);

/** The answer has a review of every move (the server is deployed on its own: an answer of another
 *  shape fails the review instead of breaking the page) */
export function isReviewResponse(body: unknown, moves: number): body is ReviewResponse {
  if (typeof body !== 'object' || body === null) return false;
  const answer = body as Record<string, unknown>;
  const perMove = ['classes', 'losses', 'bestMoves', 'comments', 'bestInComment', 'reactions'];
  return typeof answer.version === 'number' && perMove.every((key) => Array.isArray(answer[key]) && (answer[key] as unknown[]).length === moves);
}

/** The server's rules version, asked once per page load (null when it can't be reached) */
let versionRequest: Promise<number | null> | null = null;
export function serverVersion(): Promise<number | null> {
  versionRequest ??= fetch(`${API}/version`)
    .then((response) => (response.ok ? response.json() : null))
    .then((body) => (typeof body?.version === 'number' ? body.version : null))
    .catch(() => null);
  return versionRequest;
}
