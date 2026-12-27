import type { Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';

/**
 * The review server (chess-evaluate-backend) is a private repository, so the E2E tests don't run it:
 * its answers for the games the tests review are recorded in e2e/reviews.json (by
 * scripts/record-e2e-reviews.mjs, with the server running), and the page gets them from here, by the
 * game's moves. With REVIEW_API set the static server passes /api/ to a real server instead.
 */
const FILE = new URL('./reviews.json', import.meta.url);
const RECORDED: { version: number; games: Record<string, unknown> } = existsSync(FILE)
  ? JSON.parse(readFileSync(FILE, 'utf8'))
  : { version: 0, games: {} };

export const reviewKey = (moves: string[], startFen?: string) => `${startFen ? `${startFen}|` : ''}${moves.join(' ')}`;

export async function answerReviews(page: Page) {
  if (process.env.REVIEW_API) return;
  await page.route('**/api/review/version', (route) => route.fulfill({ json: { version: RECORDED.version } }));
  await page.route('**/api/review', (route) => {
    const { moves, startFen } = route.request().postDataJSON() as { moves: string[]; startFen?: string };
    const answer = RECORDED.games[reviewKey(moves, startFen)];
    // A game not recorded: record it (scripts/record-e2e-reviews.mjs)
    return answer ? route.fulfill({ json: answer }) : route.fulfill({ status: 503, body: 'not recorded' });
  });
}
