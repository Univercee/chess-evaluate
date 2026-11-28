import { expect, Page, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { LEGAL_MATE_PGN } from './fixtures';

// The build ran without an admin server, so the pages carry the default SEO texts
const seo = JSON.parse(readFileSync(new URL('../seo.defaults.json', import.meta.url), 'utf8'));

/** The sidebar's import panel: choose a tab, paste, load */
async function paste(page: Page, tab: 'PGN' | 'FEN', text: string) {
  await page.getByRole('tab', { name: tab }).click();
  await page.getByLabel(tab === 'PGN' ? 'Paste a PGN' : 'Paste a FEN').fill(text);
  await page.getByRole('button', { name: 'Load', exact: true }).click();
}

test.describe('pages', () => {
  for (const [path, page] of [
    ['/', 'home'],
    ['/play', 'play'],
    ['/profile', 'profile'],
  ] as const) {
    test(`${path}: its own title, h1 and text, also without JavaScript`, async ({ page: tab, browser }) => {
      const texts = seo.pages[page].en;
      const response = await tab.goto(path);
      expect(response?.status()).toBe(200);
      await expect(tab).toHaveTitle(texts.title);
      await expect(tab.getByRole('heading', { level: 1 })).toHaveText(texts.heading);
      await expect(tab.getByText(texts.intro)).toBeVisible();

      // What crawlers without JS get: the static HTML of that page
      const noJs = await browser.newContext({ javaScriptEnabled: false });
      const raw = await noJs.newPage();
      await raw.goto(path);
      await expect(raw.getByRole('heading', { level: 1 })).toHaveText(texts.heading);
      await expect(raw.locator('link[rel="canonical"]')).toHaveAttribute('href', `https://chess.example.test/${path.slice(1)}`);
      await noJs.close();
    });
  }

  test('footer links and the language switch', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Site sections' }).getByRole('link', { name: 'Play' }).click();
    await expect(page).toHaveURL(/\/play$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(seo.pages.play.en.heading);

    await page.getByRole('button', { name: /^EN/ }).click();
    await page.getByRole('option', { name: 'Русский' }).click();
    await expect(page).toHaveURL(/\/play\?lang=ru$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(seo.pages.play.ru.heading);
    await expect(page).toHaveTitle(seo.pages.play.ru.title);
  });

  test('an unknown path answers 404 and still opens the app', async ({ page }) => {
    const response = await page.goto('/no-such-page');
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(seo.pages.home.en.heading);
  });
});

test.describe('analysis', () => {
  test('a pasted PGN: moves, navigation and the result on the board', async ({ page }) => {
    await page.goto('/');
    await paste(page, 'PGN', LEGAL_MATE_PGN);

    // The move list starts collapsed, so the review button is in view; its buttons still work
    await expect(page.getByRole('button', { name: 'Moves' })).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('button', { name: 'Start game review' })).toBeInViewport();
    await page.getByRole('button', { name: 'Last move' }).click();

    // Mate: the result on the evaluation bar and on both kings
    await expect(page.getByText('1-0', { exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Win · Checkmate', exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Loss · Checkmate', exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'First move' }).click();
    await expect(page.locator('[data-square="e2"] [data-piece="wP"]')).toBeVisible();
  });

  test('the game review runs to the end with Stockfish', async ({ page }) => {
    test.setTimeout(180_000);
    await page.goto('/');
    await paste(page, 'PGN', LEGAL_MATE_PGN);
    // Exact matches: the SEO text below the board mentions accuracy and game rating too
    const accuracy = page.getByText('Accuracy', { exact: true });
    await expect(accuracy).toHaveCount(0);
    await page.getByRole('button', { name: 'Start game review' }).click();
    // Running: it can be stopped
    await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
    // Accuracy shows once every move has been evaluated, and the run is over
    await expect(accuracy).toBeVisible({ timeout: 150_000 });
    await expect(page.getByText('Game rating', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Stop', exact: true })).toHaveCount(0);
  });

  test('a pasted FEN opens from the side to move', async ({ page }) => {
    await page.goto('/');
    await paste(page, 'FEN', 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2');
    // Black to move: the board is turned, h1 is the first square drawn
    await expect(page.locator('[data-square]').first()).toHaveAttribute('data-square', 'h1');
    await expect(page.locator('[data-square="e5"] [data-piece="bP"]')).toBeVisible();
  });
});

test.describe('play', () => {
  test('the bot answers a move', async ({ page }) => {
    await page.goto('/play');
    // The analysis screen's board stays in the page (hidden): use the visible one
    const square = (name: string) => page.locator(`[data-square="${name}"]:visible`);
    // A real mouse drag in steps: the board uses HTML5 drag and drop, which needs the moves between
    await expect(square('e2').locator('[data-piece="wP"]')).toBeVisible();
    const center = async (name: string) => {
      const box = (await square(name).boundingBox())!;
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    const from = await center('e2');
    const to = await center('e4');
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x, from.y - 10, { steps: 5 });
    await page.mouse.move(to.x, to.y, { steps: 15 });
    await page.mouse.up();
    await expect(square('e4').locator('[data-piece="wP"]')).toBeVisible();
    // Any first reply puts a black piece on the 5th or 6th rank
    await expect(page.locator('[data-square$="5"]:visible [data-piece^="b"], [data-square$="6"]:visible [data-piece^="b"]')).toHaveCount(1, {
      timeout: 20_000,
    });
  });
});
