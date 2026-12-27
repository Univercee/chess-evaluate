import { expect, Page, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { DEAD_SPOKEN } from '../src/fx/dead';
import { LEGAL_MATE_PGN } from './fixtures';
import { answerReviews } from './reviewServer';

/** Morphy's Opera Game: 10.Nxb5 (ply 19) is brilliant in the live review */
const OPERA_PGN =
  '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0';

/** 24.Qa8+ throws the win away: Black's reply repeats the position, and the next check does it for the third time */
const REPETITION_PGN =
  '1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Bf5 5. Ng3 Bg6 6. Nf3 Nf6 7. h4 h5 8. Ne5 Bh7 9. Bd3 Qxd4 10. Nxf7 Bxd3 11. Nxh8 Qe5+ 12. Be3 Bh7 13. O-O Nbd7 14. Re1 Qxb2 15. Nxh5 Qxc2 16. Nxf6+ Nxf6 17. Qd4 Qe4 18. Qb2 Qxh4 19. Qxb7 Rd8 20. Bc5 Ng4 21. Qxc6+ Rd7 22. Qc8+ Rd8 23. Qc6+ Rd7 24. Qa8+ Rd8 25. Qc6+ 1/2-1/2';

// The review server's answers (e2e/reviews.json)
test.beforeEach(({ page }) => answerReviews(page));

// The pages carry the SEO texts of seo.defaults.json
const seo = JSON.parse(readFileSync(new URL('../seo.defaults.json', import.meta.url), 'utf8'));

/** The sidebar's import panel: choose a tab, paste, load */
async function paste(page: Page, tab: 'PGN' | 'FEN', text: string) {
  await page.getByRole('tab', { name: tab }).click();
  await page.getByLabel(tab === 'PGN' ? 'Paste a PGN' : 'Paste a FEN').fill(text);
  await page.getByRole('button', { name: 'Load', exact: true }).click();
}

/** The settings menu (gear icon in the header) */
async function openSettings(page: Page) {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
}

test.describe('pages', () => {
  for (const [path, page] of [
    ['/', 'home'],
    ['/analysis', 'analysis'],
    ['/play', 'play'],
    ['/openings', 'openings'],
    ['/profile', 'profile'],
    ['/animations', 'animations'],
    ['/privacy', 'privacy'],
    ['/terms', 'terms'],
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

  for (const [path, page, lang, image] of [
    ['/?lang=ru', 'home', 'ru', 'og-image.ru.png'],
    ['/play?lang=zh', 'play', 'zh', 'og-image.zh.png'],
    ['/openings?lang=ru', 'openings', 'ru', 'og-image.ru.png'],
    ['/openings?lang=zh', 'openings', 'zh', 'og-image.zh.png'],
    ['/privacy?lang=ru', 'privacy', 'ru', 'og-image.ru.png'],
    ['/animations?lang=zh', 'animations', 'zh', 'og-image.zh.png'],
  ] as const) {
    test(`${path}: the static HTML is in that language (crawlers without JavaScript, link previews)`, async ({ request }) => {
      const response = await request.get(path);
      expect(response.status()).toBe(200);
      const html = await response.text();
      const texts = seo.pages[page][lang];
      expect(html).toContain(`<title>${texts.title}</title>`);
      expect(html).toContain(`<h1>${texts.heading}</h1>`);
      expect(html).toContain(`<link rel="canonical" href="https://chess.example.test${path}" />`);
      expect(html).toContain(`content="https://chess.example.test/${image}"`);
      expect((await request.get(`/${image}`)).status()).toBe(200);
      // Every page has the files' real addresses (the font preload), not Vite's placeholders
      expect(html).not.toContain('__VITE_ASSET__');
      const font = html.match(/<link rel="preload" href="([^"]+)" as="font"/)?.[1];
      expect(font).toMatch(/^\/assets\/manrope-[\w-]+\.woff2$/);
      expect((await request.get(font!)).status()).toBe(200);
    });
  }

  test('footer links and the language switch', async ({ page }) => {
    await page.goto('/');
    // The release version from package.json
    const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    await expect(page.locator('footer').getByText(`v${version}`, { exact: true })).toBeVisible();
    // The support page in a new tab: Patreon in English, Boosty in Russian (below)
    const support = (name: string) => page.locator('footer').getByRole('link', { name, exact: true });
    await expect(support('Support the project')).toHaveAttribute('href', 'https://www.patreon.com/checkblade');
    await expect(support('Support the project')).toHaveAttribute('target', '_blank');
    // The same link on the home page, in its own card under the top buttons
    const card = page.getByRole('region', { name: 'Free, with no ads' });
    await expect(card.getByRole('link', { name: 'Support the project' })).toHaveAttribute('href', 'https://www.patreon.com/checkblade');
    await page.getByRole('navigation', { name: 'Site sections' }).getByRole('link', { name: 'Play' }).click();
    await expect(page).toHaveURL(/\/play$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(seo.pages.play.en.heading);

    await page.getByRole('button', { name: /^EN/ }).click();
    await page.getByRole('option', { name: 'Русский' }).click();
    await expect(page).toHaveURL(/\/play\?lang=ru$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(seo.pages.play.ru.heading);
    await expect(page).toHaveTitle(seo.pages.play.ru.title);
    await expect(support('Поддержать проект')).toHaveAttribute('href', 'https://boosty.to/checkblade');

    // The legal pages: in the footer, the whole policy right under the heading
    await page.getByRole('navigation', { name: 'Разделы сайта' }).getByRole('link', { name: 'Политика конфиденциальности' }).click();
    await expect(page).toHaveURL(/\/privacy\?lang=ru$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(seo.pages.privacy.ru.heading);
    await expect(page.getByRole('heading', { level: 2, name: 'Публикации в соцсетях' })).toBeVisible();
    await page.getByRole('navigation', { name: 'Разделы сайта' }).getByRole('link', { name: 'Условия использования' }).click();
    await expect(page).toHaveURL(/\/terms\?lang=ru$/);
    await expect(page).toHaveTitle(seo.pages.terms.ru.title);
  });

  test('the header shows every tab when they fit, otherwise one menu with all of them', async ({ page }) => {
    const nav = page.getByRole('banner').getByRole('navigation', { name: 'Screens' });
    await page.goto('/');
    for (const name of ['Analysis', 'Play', 'Openings', 'Profile', 'Animations']) await expect(nav.getByRole('link', { name, exact: true })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Menu' })).toHaveCount(0);

    await page.setViewportSize({ width: 360, height: 740 });
    await expect(nav.getByRole('link')).toHaveCount(0);
    await nav.getByRole('button', { name: 'Menu' }).click();
    await nav.getByRole('link', { name: 'Animations', exact: true }).click();
    await expect(page).toHaveURL(/\/animations$/);
    // A choice closes it
    await expect(nav.getByRole('link')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  });

  test('on the screens the board is right under the header and the heading over the text below', async ({ page }) => {
    for (const path of ['/analysis', '/play', '/openings']) {
      await page.goto(path);
      const board = (await page.locator('[data-square="a8"]:visible').boundingBox())!;
      const heading = (await page.getByRole('heading', { level: 1 }).boundingBox())!;
      expect(board.y, path).toBeLessThan(120);
      // Under the fold
      expect(heading.y, path).toBeGreaterThan(page.viewportSize()!.height);
    }
  });

  test('an unknown path answers 404 and still opens the app', async ({ page }) => {
    const response = await page.goto('/no-such-page');
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(seo.pages.home.en.heading);
  });
});

test.describe('openings', () => {
  const current = (page: Page) => page.getByRole('region', { name: 'Current opening' });
  /** The name in the card, not those of the book moves under it */
  const name = (page: Page) => current(page).locator('[aria-live] p').first();
  const piece = (page: Page, square: string, code: string) => page.locator(`[data-square="${square}"]:visible [data-piece="${code}"]`);

  test('the search puts an opening on the board; theory goes on by its moves, by hand and back', async ({ page }) => {
    await page.goto('/openings');
    await expect(current(page).getByText('Starting position')).toBeVisible();
    await page.getByRole('searchbox', { name: 'Search openings' }).fill('najdorf');
    await page.getByTitle('Sicilian Defense: Najdorf Variation', { exact: true }).click();
    await expect(name(page)).toHaveText('Sicilian Defense: Najdorf VariationB90');
    await expect(piece(page, 'a6', 'bP')).toBeVisible();

    // A book move from the list: the English Attack
    await current(page).getByRole('button', { name: /^6\. Be3 / }).click();
    await expect(piece(page, 'e3', 'wB')).toBeVisible();
    await expect(name(page)).toContainText('Najdorf Variation, English Attack');

    // A move by hand that isn't theory, in two clicks; then back to the last book move
    await page.locator('[data-square="h7"]:visible').click();
    await page.locator('[data-square="h5"]:visible').click();
    await page.locator('[data-square="a2"]:visible').click();
    await page.locator('[data-square="a3"]:visible').click();
    await expect(piece(page, 'a3', 'wP')).toBeVisible();
    await expect(current(page).getByText('Out of theory')).toBeVisible();
    await current(page).getByRole('button', { name: 'Back to the last book move' }).click();
    await expect(piece(page, 'a2', 'wP')).toBeVisible();
    await expect(current(page).getByText('Out of theory')).toHaveCount(0);

    await page.getByRole('button', { name: 'Start over' }).click();
    await expect(current(page).getByText('Starting position')).toBeVisible();
  });

  test('the names and the search are in the language of the site', async ({ page }) => {
    await page.goto('/openings?lang=ru');
    await page.getByRole('searchbox').fill('найдорф');
    await page.getByTitle('Сицилианская защита: вариант Найдорфа · Sicilian Defense: Najdorf Variation', { exact: true }).click();
    const card = page.getByRole('region', { name: 'Текущий дебют' }).locator('[aria-live] p').first();
    await expect(card).toHaveText('Сицилианская защита: вариант НайдорфаB90');
    await page.getByRole('button', { name: 'Открыть в анализе' }).click();
    await expect(page.locator('[data-opening="b"]')).toHaveText('Сицилианская защита: вариант Найдорфа');
  });

  test('a dragged piece, a family of the list, and the line opened in the analysis', async ({ page }) => {
    await page.goto('/openings');
    await expect(current(page).getByRole('button', { name: /^1\. e4 / })).toBeVisible();
    const from = (await page.locator('[data-square="e2"]:visible').boundingBox())!;
    const to = (await page.locator('[data-square="e4"]:visible').boundingBox())!;
    const x = from.x + from.width / 2;
    await page.mouse.move(x, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(x, from.y + from.height / 2 - 10, { steps: 5 });
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 15 });
    await page.mouse.up();
    await expect(name(page)).toContainText("King's Pawn Game");

    await page.getByRole('button', { name: /^French Defense/ }).click();
    await page.getByTitle('French Defense: Exchange Variation', { exact: true }).click();
    await page.getByRole('button', { name: 'Open in analysis' }).click();
    await expect(page).toHaveURL(/\/analysis$/);
    // The board first asks whether to review the game (the sidebar waits under its shade)
    await page.getByRole('button', { name: 'Continue without review' }).click();
    await page.locator('button[aria-label="Last move"]:visible').click();
    await expect(piece(page, 'd5', 'wP')).toBeVisible();
    const step = page.getByText(/^\d+ \/ 5$/).filter({ visible: true });
    await expect(step).toHaveText('5 / 5');

    // The arrow keys step only through the screen that is shown
    await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Openings', exact: true }).click();
    await expect(step).toHaveText('5 / 5');
    await page.keyboard.press('ArrowLeft');
    await expect(step).toHaveText('4 / 5');
    await page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: 'Analysis', exact: true }).click();
    await expect(step).toHaveText('5 / 5');
  });
});

test.describe('animations page', () => {
  /** A demo card, by its effect (its board mounts once it comes near the screen) */
  const card = (page: Page, effect: string) => page.locator(`article[data-demo="${effect}"]`);
  // first(): while the iaido cut runs, a tile it crosses is drawn as two clipped copies
  const piece = (page: Page, effect: string, square: string, code: string) =>
    page.locator(`[data-boardid="demo-${effect}"] [data-square="${square}"] [data-piece="${code}"]`).first();

  test('from the home page, each effect plays its move and goes back, one at a time', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'All animations' }).click();
    await expect(page).toHaveURL(/\/animations$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(seo.pages.animations.en.heading);
    // The animation's name is the card's heading, its move class under it
    for (const [effect, name, label] of [
      ['quake', 'Earthshake', 'Brilliant'],
      ['impact', 'Crimson Eye', 'Brilliant'],
      ['dead', 'Already Dead', 'Brilliant'],
      ['iaido', 'Iaido', 'Only move'],
      ['barrier', 'Sealing barrier', 'Blunder'],
    ]) {
      await expect(card(page, effect).getByRole('heading', { level: 2, name, exact: true })).toBeVisible();
      await expect(card(page, effect).getByText(label, { exact: true })).toBeVisible();
    }
    // The pieces each one can play for: the earthshake every piece, the impact the knight
    const pieces = (effect: string) => card(page, effect).getByRole('list', { name: 'Pieces' }).getByRole('img');
    await expect(pieces('impact')).toHaveCount(1);
    await expect(pieces('impact').first()).toHaveAccessibleName('Knight');
    await expect(pieces('dead')).toHaveCount(1);
    await expect(pieces('dead').first()).toHaveAccessibleName('Rook');
    await expect(pieces('quake')).toHaveCount(6);
    await expect(pieces('iaido')).toHaveCount(6);
    // By default the knight has the impact and the rook Already Dead: dimmed on the earthshake's card
    await expect(card(page, 'quake').locator('li[data-piece-state="other"]')).toHaveCount(2);
    await expect(card(page, 'quake').getByRole('img', { name: 'Knight', exact: true })).toHaveAttribute('title', 'Knight: Crimson Eye');
    await expect(card(page, 'quake').getByRole('img', { name: 'Rook', exact: true })).toHaveAttribute('title', 'Rook: Already Dead');

    // 5.Nxe5: the knight goes from f3 to e5 at once, then the board goes back to the position before
    await card(page, 'quake').scrollIntoViewIfNeeded();
    await expect(piece(page, 'quake', 'f3', 'wN')).toBeVisible();
    await card(page, 'quake').getByRole('button', { name: 'Play', exact: true }).click();
    await expect(piece(page, 'quake', 'e5', 'wN')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('[data-fx="impact"]')).toHaveCount(0);
    await expect(card(page, 'quake').locator('[data-fx="quake"]').first()).toBeAttached();
    await expect(piece(page, 'quake', 'f3', 'wN')).toBeVisible({ timeout: 10_000 });
    await expect(card(page, 'quake').getByRole('button', { name: 'Play', exact: true })).toBeEnabled();

    // The impact: the knight waits on f3 through its prelude, then dashes to e5
    await card(page, 'impact').getByRole('button', { name: 'Play', exact: true }).click();
    // Its overlay, and the tiles pushing the pieces
    await expect(card(page, 'impact').locator('[data-fx="impact"]').first()).toBeAttached();
    await expect(card(page, 'impact').locator('[data-fx="quake"]')).toHaveCount(0);
    await expect(piece(page, 'impact', 'f3', 'wN')).toBeVisible();
    await expect(piece(page, 'impact', 'e5', 'wN')).toBeVisible({ timeout: 5000 });
    await expect(piece(page, 'impact', 'f3', 'wN')).toBeVisible({ timeout: 10_000 });

    // Already Dead, on a position of its own: 1.Re8+, the cut and the slice under it (in the spoken version, the phrase first)
    await expect(card(page, 'dead').getByText('1. Re8+', { exact: true })).toBeVisible();
    await card(page, 'dead').getByRole('button', { name: 'Play', exact: true }).click();
    await expect(piece(page, 'dead', 'e8', 'wR')).toBeVisible({ timeout: 5000 });
    await expect(card(page, 'dead').locator('[data-fx="slice"]').first()).toBeAttached();
    await expect(card(page, 'dead').locator('[data-ad="char"]')).toHaveCount(DEAD_SPOKEN ? 10 : 0);
    // The red line drawn behind the rook is whole once it has landed (one copy in each half of the board)
    await expect(card(page, 'dead').locator('[data-ad="trail-line"]')).toHaveCount(2);
    await expect(card(page, 'dead').locator('[data-ad="trail-window"]').first()).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
    await expect(card(page, 'dead').getByText('なにっ？！', { exact: true })).toHaveCount(DEAD_SPOKEN ? 1 : 0);
    // The rook drawn over the darkened board and the stroke
    await expect(card(page, 'dead').locator('[data-ad="piece"] [data-piece="wR"]')).toBeAttached({ timeout: 5000 });
    // ...and, in the spoken version, the opponent's king
    await expect(card(page, 'dead').locator('[data-ad="piece"] [data-piece="bK"]')).toHaveCount(DEAD_SPOKEN ? 1 : 0);
    await expect(piece(page, 'dead', 'e1', 'wR')).toBeVisible({ timeout: 10_000 });

    // Starting another card puts the playing one back: 5...Bxd1 while 6.Bxf7+ plays
    await card(page, 'iaido').getByRole('button', { name: 'Play', exact: true }).click();
    await expect(piece(page, 'iaido', 'f7', 'wB')).toBeVisible({ timeout: 5000 });
    await card(page, 'barrier').getByRole('button', { name: 'Play', exact: true }).click();
    await expect(piece(page, 'barrier', 'd1', 'bB')).toBeVisible({ timeout: 5000 });
    await expect(piece(page, 'iaido', 'c4', 'wB')).toBeVisible();
  });

  test('Already Dead: resizing the board mid-effect drops the overlay, no rook left on a wrong square', async ({ page }) => {
    await page.goto('/animations');
    await card(page, 'dead').scrollIntoViewIfNeeded();
    await card(page, 'dead').getByRole('button', { name: 'Play', exact: true }).click();
    await expect(card(page, 'dead').locator('[data-ad="piece"]')).toHaveCount(DEAD_SPOKEN ? 2 : 1);
    await page.setViewportSize({ width: 700, height: 800 });
    await expect(card(page, 'dead').locator('[data-ad]')).toHaveCount(0, { timeout: 700 });
  });

  test('the filter shows the animations a move and piece can have', async ({ page }) => {
    await page.goto('/animations');
    const filter = page.getByRole('group', { name: 'Filter animations' });
    await filter.getByRole('group', { name: 'Move' }).getByRole('button', { name: 'Brilliant' }).click();
    await filter.getByRole('group', { name: 'Piece' }).getByRole('button', { name: 'Knight' }).click();
    await expect(page.locator('article[data-demo]')).toHaveCount(2);
    await expect(card(page, 'quake')).toBeVisible();
    await expect(card(page, 'impact')).toBeVisible();
    await filter.getByRole('group', { name: 'Piece' }).getByRole('button', { name: 'Bishop' }).click();
    await expect(page.locator('article[data-demo]')).toHaveCount(1);
    await filter.getByRole('group', { name: 'Move' }).getByRole('button', { name: 'All', exact: true }).click();
    await expect(page.locator('article[data-demo]')).toHaveCount(3);
  });

  test('choosing an animation for pieces, with a notification, kept after a reload', async ({ page }) => {
    await page.goto('/animations');
    // Without a piece in the filter, only "for all" can be used; the earthshake doesn't play for the knight yet
    const forAll = (effect: string) => card(page, effect).getByRole('button', { name: 'For all pieces' });
    await expect(card(page, 'quake').getByRole('button', { name: 'For a piece', exact: true })).toBeDisabled();
    await expect(forAll('quake')).toHaveAttribute('aria-pressed', 'false');
    await expect(forAll('impact')).toHaveAttribute('aria-pressed', 'true');
    await forAll('quake').click();
    const status = page.getByRole('status');
    await expect(status).toContainText('Earthshake chosen');
    await expect(status).toContainText('Crimson Eye no longer plays for: knight');
    await expect(card(page, 'quake').locator('li[data-piece-state="used"]')).toHaveCount(6);
    await expect(card(page, 'impact').locator('li[data-piece-state="other"]')).toHaveCount(1);
    await expect(forAll('quake')).toHaveAttribute('aria-pressed', 'true');
    await expect(forAll('impact')).toHaveAttribute('aria-pressed', 'false');

    await page.reload();
    await expect(card(page, 'impact').locator('li[data-piece-state="other"]')).toHaveCount(1);

    // Back to Crimson Eye for the knight, from the filter
    await page.getByRole('group', { name: 'Piece' }).getByRole('button', { name: 'Knight' }).click();
    const forKnight = card(page, 'impact').getByRole('button', { name: 'For the knight' });
    await expect(forKnight).toHaveAttribute('aria-pressed', 'false');
    await forKnight.click();
    await expect(page.getByRole('status')).toContainText('Earthshake no longer plays for: knight');
    await expect(card(page, 'impact').locator('li[data-piece-state="used"]')).toHaveCount(1);
    await expect(forKnight).toHaveAttribute('aria-pressed', 'true');
    // Pressed again: none at all for it
    await forKnight.click();
    await expect(page.getByRole('status')).toContainText('Crimson Eye removed');
    await expect(card(page, 'impact').locator('li[data-piece-state="none"]')).toHaveCount(1);
    await expect(card(page, 'quake').getByRole('img', { name: 'Knight', exact: true })).toHaveAttribute('title', 'Knight: no animation');
  });

  test('is in the footer', async ({ page }) => {
    await page.goto('/play?lang=ru');
    await page.getByRole('navigation', { name: 'Разделы сайта' }).getByRole('link', { name: 'Анимации' }).click();
    await expect(page).toHaveURL(/\/animations\?lang=ru$/);
    await expect(page).toHaveTitle(seo.pages.animations.ru.title);
    await expect(card(page, 'iaido').getByRole('button', { name: 'Показать' })).toBeVisible();
  });
});

test.describe('home page', () => {
  test('the showcase game plays itself, pauses and steps', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Start over' }).scrollIntoViewIfNeeded();
    // It starts on its own once the page is idle: 1.e4, then 1...e5
    await expect(page.locator('[data-square="e4"]:visible [data-piece="wP"]')).toBeVisible({ timeout: 8000 });
    await expect(page.locator('p[aria-live="polite"]').getByText('1. e4', { exact: true })).toBeVisible();
    // Shade comments on it beside the board, as in a review
    await expect(page.locator('[data-current-move]:visible')).toContainText('1. e4');
    await expect(page.locator('[data-square="e5"]:visible [data-piece="bP"]')).toBeVisible({ timeout: 8000 });

    // Paused, it stays put; the step buttons move one move at a time
    await page.getByRole('button', { name: 'Pause' }).click();
    const shown = await page.locator('p[aria-live="polite"]').textContent();
    await page.waitForTimeout(2000);
    await expect(page.locator('p[aria-live="polite"]')).toHaveText(shown ?? '');
    await page.getByRole('button', { name: 'Start over' }).click();
    await page.getByRole('button', { name: 'Pause' }).click();
    await expect(page.locator('p[aria-live="polite"]')).toHaveText('');
    for (let i = 0; i < 9; i++) await page.getByRole('button', { name: 'Next move' }).click();
    // 5.Nxe5: Legall's brilliant queen sacrifice, with its badge on the board
    await expect(page.locator('p[aria-live="polite"]').getByText('5. Nxe5', { exact: true })).toBeVisible();
    await expect(page.locator('p[aria-live="polite"]').getByText('Brilliant', { exact: true })).toBeVisible();
    await expect(page.locator('[data-square="e5"]:visible [data-piece="wN"]')).toBeVisible();

    // Back and forward at a normal pace, twice: each time the impact's prelude plays, the knight waiting
    // on f3 for it, then it dashes to e5 (a move shown again is a new showing, its prelude not yet played)
    for (let i = 0; i < 2; i++) {
      await page.getByRole('button', { name: 'Previous move' }).click();
      await page.waitForTimeout(600);
      await page.getByRole('button', { name: 'Next move' }).click();
      await expect(page.locator('[data-fx="impact"]').first()).toBeAttached();
      await page.waitForTimeout(400);
      await expect(page.locator('[data-square="f3"]:visible [data-piece="wN"]')).toBeVisible();
      await expect(page.locator('[data-square="e5"]:visible [data-piece="wN"]')).toBeVisible({ timeout: 3000 });
      await page.waitForTimeout(2000);
    }
  });

  for (const width of [390, 1280]) {
    test(`the page is there before the showcase, which moves nothing when it comes (${width}px)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      const scripts: string[] = [];
      page.on('request', (request) => scripts.push(new URL(request.url()).pathname));
      let release = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route(/\/assets\/ShowcaseGame-.*\.js$/, async (route) => {
        await held;
        await route.continue();
      });
      await page.goto('/', { waitUntil: 'commit' });
      const features = page.locator('#landing-features');
      const moment = page.locator('article:visible').first();
      await expect(features).toBeVisible();
      await expect(page.getByRole('button', { name: 'Start over' })).toHaveCount(0);
      await page.evaluate(() => document.fonts.ready);
      const before = [await features.boundingBox(), await moment.boundingBox()];
      release();
      await expect(page.getByRole('button', { name: 'Start over' })).toBeVisible();
      await expect(page.getByRole('img', { name: 'Shade' })).toBeVisible();
      expect([await features.boundingBox(), await moment.boundingBox()]).toEqual(before);
      // The analysis isn't downloaded here
      expect(scripts.filter((path) => /\/assets\/App-/.test(path))).toEqual([]);
    });
  }

  test('a part whose file is gone after a deploy says so, the rest of the site stays, and a reload brings it', async ({ page }) => {
    const gone = /\/assets\/(App|ShowcaseGame)-.*\.js$/;
    await page.route(gone, (route) => route.fulfill({ status: 404 }));
    await page.goto('/');
    const note = page.getByRole('alert').filter({ hasText: "didn't load", visible: true });
    // The showcase, then the analysis
    await expect(note).toHaveCount(1);
    await page.getByRole('link', { name: 'Analyze a position' }).click();
    await expect(page).toHaveURL(/\/analysis$/);
    await expect(note).toHaveCount(1);
    await page.getByRole('link', { name: 'Openings', exact: true }).first().click();
    await expect(page.locator('[data-square="e2"]:visible')).toBeVisible();
    await expect(note).toHaveCount(0);
    await page.goBack();
    await page.unroute(gone);
    await note.getByRole('button', { name: 'Reload the page' }).click();
    await expect(page.getByRole('tab', { name: 'PGN' })).toBeVisible();
  });

  test('the buttons at the top open the analysis, the openings and the animations', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Explore openings' }).click();
    await expect(page).toHaveURL(/\/openings$/);
    await page.goBack();
    // The first one after the header's tab
    await page.getByRole('link', { name: 'Animations', exact: true }).nth(1).click();
    await expect(page).toHaveURL(/\/animations$/);
    await page.goBack();
    await page.getByRole('link', { name: 'Analyze a position' }).click();
    await expect(page).toHaveURL(/\/analysis$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(seo.pages.analysis.en.heading);
    await expect(page.getByRole('tab', { name: 'PGN' })).toBeVisible();
  });
});

test.describe('analysis', () => {
  test('a pasted PGN: moves, navigation and the result on the board', async ({ page }) => {
    await page.goto('/analysis');
    // Before an import Shade waits for a game
    await expect(page.getByRole('img', { name: 'Shade' })).toHaveAttribute('data-frame', 'idle');
    await expect(page.locator('[data-mascot-line]:visible')).toHaveText("Show me a game. Let's see what you've done.");
    // A poke: he snaps at it for a while, then his line comes back
    await page.getByRole('img', { name: 'Shade' }).click();
    await expect(page.locator('[data-mascot-line]:visible')).toHaveText('Hands off.');
    await expect(page.locator('[data-mascot-line]:visible')).toHaveText("Show me a game. Let's see what you've done.", { timeout: 5000 });
    // and the importer is in his card
    await expect(page.getByRole('region', { name: 'Shade' }).getByRole('tab', { name: 'PGN' })).toBeVisible();
    await paste(page, 'PGN', LEGAL_MATE_PGN);

    // The board asks whether to review the game; going on without leaves the start in the sidebar
    await expect(page.getByRole('button', { name: 'Close the review' })).toBeVisible();
    // The one under the move navigation waits, disabled
    await expect(page.getByRole('button', { name: 'Start game review', disabled: true })).toBeVisible();
    await page.getByRole('button', { name: 'Continue without review' }).click();
    await expect(page.getByRole('button', { name: 'Close the review' })).toHaveCount(0);
    // The move list starts collapsed; its buttons and the graph (empty until reviewed) are still there,
    // and the review's button is under Flip board
    await expect(page.getByRole('button', { name: 'Moves' })).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('img', { name: 'Evaluation graph' })).toBeVisible();
    await expect(page.locator('aside button', { hasText: 'Flip board' }).locator('+ div').getByRole('button', { name: 'Start game review' })).toBeVisible();
    await page.getByRole('button', { name: 'Last move' }).click();

    // The opening as each side played it, without a review
    for (const side of ['w', 'b']) await expect(page.locator(`[data-opening="${side}"]`)).toHaveText('Philidor Defense');

    // Mate: the result on the evaluation bar and on both kings
    await expect(page.getByText('1-0', { exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Win · Checkmate', exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Loss · Checkmate', exact: true })).toBeVisible();
    // On the analysis board they fade out after a while
    await expect(page.getByRole('img', { name: 'Win · Checkmate', exact: true })).toHaveCount(0, { timeout: 6000 });

    await page.getByRole('button', { name: 'First move' }).click();
    await expect(page.locator('[data-square="e2"]:visible [data-piece="wP"]')).toBeVisible();

    // While the game is loaded the importer is gone, and Shade is in its place, waiting for a review
    await expect(page.getByRole('tab', { name: 'PGN' })).toBeHidden();
    await expect(page.getByRole('img', { name: 'Shade' })).toHaveAttribute('data-frame', 'idle');
    await expect(page.locator('[data-mascot-line]:visible')).toHaveText("No review yet. Start one and I'll tell you everything about you.");

    // Closing the game opens the importer again, with nothing of the game kept
    // and Shade waiting for another game
    await page.getByRole('button', { name: 'Close game' }).click();
    await expect(page.locator('[data-mascot-line]:visible')).toHaveText("Show me a game. Let's see what you've done.");
    await expect(page.locator('[data-current-move]:visible')).toHaveCount(0);
    await expect(page.getByRole('tab', { name: 'PGN' })).toBeVisible();
    await page.getByRole('tab', { name: 'PGN' }).click();
    await expect(page.getByLabel('Paste a PGN')).toHaveValue('');
  });

  test('the live evaluation sees a draw by repetition', async ({ page }) => {
    await page.goto('/analysis');
    await paste(page, 'PGN', REPETITION_PGN);
    await page.getByRole('button', { name: 'Continue without review' }).click();
    await page.getByRole('button', { name: 'Last move' }).click();
    const previous = page.getByRole('button', { name: 'Previous move' });
    for (let i = 0; i < 3; i++) await previous.click();
    // White is winning, until the queen goes back to where the position repeats
    const bar = page.locator('[data-eval-bar]:visible');
    await expect(bar).toHaveText(/^\+[3-9]\.\d$/, { timeout: 10_000 });
    await page.getByRole('button', { name: 'Next move' }).click();
    await expect(bar).toHaveText(/^[+-]?0\.\d$/, { timeout: 10_000 });
  });

  test('the game review runs to the end with Stockfish', async ({ page }) => {
    test.setTimeout(180_000);
    await page.goto('/analysis');
    await paste(page, 'PGN', LEGAL_MATE_PGN);
    // Exact matches: the SEO text below the board mentions accuracy and game rating too
    const accuracy = page.getByText('Accuracy', { exact: true });
    await expect(accuracy).toHaveCount(0);
    // Started from the board, which shows its progress and then its results
    await page.getByRole('button', { name: 'Start game review', disabled: false }).click();
    // Running: it can be stopped
    await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
    // The sidebar keeps its button meanwhile, disabled (nothing in the panel jumps)
    await expect(page.getByRole('button', { name: 'Start game review', disabled: true })).toBeVisible();
    // Accuracy shows once every move has been evaluated, and the run is over
    await expect(accuracy).toBeVisible({ timeout: 150_000 });
    await expect(page.getByText('Game rating', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Stop', exact: true })).toHaveCount(0);
    // The results leave the board, and the sidebar shows them again
    await expect(page.getByRole('button', { name: 'Show review results' })).toBeDisabled();
    await page.getByRole('button', { name: 'Go to the board' }).click();
    await expect(accuracy).toHaveCount(0);
    await page.getByRole('button', { name: 'Show review results' }).click();
    await expect(accuracy).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(accuracy).toHaveCount(0);
    // The graph is under the move navigation: a click on its right edge goes to the last move
    const graph = page.getByRole('img', { name: 'Evaluation graph' });
    const box = (await graph.boundingBox())!;
    await graph.click({ position: { x: box.width - 2, y: 30 } });
    await expect(page.getByText('13 / 13', { exact: true })).toBeVisible();
    // Shade, the mascot, reacts with his emotion and a line of his own, the move's class under it. He
    // roots against the player, the side at the board's bottom, White here: White's 7.Nd5 mate disgusts
    // him (what a weakling), and Black's 5...Bxd1 blunder hands White a won game: despair
    const shade = page.getByRole('img', { name: 'Shade' });
    await expect(shade).toHaveAttribute('data-frame', 'disgust');
    await expect(page.locator('[data-mascot-line]:visible')).not.toBeEmpty();
    await expect(page.locator('[data-current-move]:visible')).toContainText('7. Nd5#');
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft');
    await expect(page.getByText('10 / 13', { exact: true })).toBeVisible();
    await expect(shade).toHaveAttribute('data-frame', 'despair');
    await expect(page.locator('[data-current-move]:visible')).toContainText('5... Bxd1');
    await expect(page.locator('[data-current-move]:visible').getByRole('img', { name: 'Blunder' })).toBeVisible();
    // The comment after his line tells what the blunder allows: a mate threatened before it
    await expect(page.locator('[data-move-comment]:visible')).toHaveText('Ignores the threat of mate in 2: 6.Bxf7+ Ke7 7.Nd5#.');
    // Show plays that line on the board, the card staying on the blunder, and pauses on its last position;
    // the line is a variation in the move list
    const pieceOn = (square: string) => page.locator(`[data-square="${square}"]:visible [data-piece]`);
    const show = page.getByRole('button', { name: 'Show', exact: true });
    const pause = page.getByRole('button', { name: 'Pause', exact: true });
    const resume = page.getByRole('button', { name: 'Continue', exact: true });
    const next = page.getByRole('button', { name: 'Next move', exact: true });
    await show.click();
    await expect(pieceOn('f7')).toHaveAttribute('data-piece', 'wB');
    await expect(page.getByText('Variation', { exact: true })).toBeVisible();
    await expect(page.locator('[data-current-move]:visible')).toContainText('5... Bxd1');
    await expect(pieceOn('d5')).toHaveAttribute('data-piece', 'wN');
    await expect(show).toBeVisible();
    await expect(next).toBeDisabled();
    // Back and forward by hand, by the keys and the buttons; paused there
    await page.keyboard.press('ArrowLeft');
    await expect(pieceOn('d5')).toHaveCount(0);
    await expect(resume).toBeVisible();
    await next.click();
    await expect(pieceOn('d5')).toHaveAttribute('data-piece', 'wN');
    // Started over, then stepped by hand while it plays: paused, and it stays there until Continue
    await show.click();
    await expect(pieceOn('f7')).toHaveAttribute('data-piece', 'wB');
    await page.keyboard.press('Home');
    await expect(resume).toBeVisible();
    await expect(pieceOn('f7')).toHaveAttribute('data-piece', 'bP');
    await page.waitForTimeout(1800);
    await expect(pieceOn('f7')).toHaveAttribute('data-piece', 'bP');
    await resume.click();
    await expect(pieceOn('f7')).toHaveAttribute('data-piece', 'wB');
    await pause.click();
    await expect(resume).toBeVisible();
    // A piece dragged from the paused line goes on from it as the user's own variation
    const [king, target] = [(await pieceOn('e8').boundingBox())!, (await page.locator('[data-square="e7"]:visible').boundingBox())!];
    await page.mouse.move(king.x + king.width / 2, king.y + king.height / 2);
    await page.mouse.down();
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 15 });
    await page.mouse.up();
    await expect(pieceOn('e7')).toHaveAttribute('data-piece', 'bK');
    await expect(show).toBeVisible();
    // Back to the game
    await page.getByRole('button', { name: 'Back to game', exact: true }).first().click();
    await expect(pieceOn('f7')).toHaveAttribute('data-piece', 'bP');
    await expect(page.getByText('Variation', { exact: true })).toHaveCount(0);
    await expect(page.getByText('10 / 13', { exact: true })).toBeVisible();
    // Flipped, the player is Black, and he gloats over the player's blunder
    await page.getByRole('button', { name: 'Flip board' }).click();
    await expect(shade).toHaveAttribute('data-frame', 'elation');
    await page.getByRole('button', { name: 'Flip board' }).click();
    // The first moves are opening theory, marked in the list too (1.e4 to 3.Bc4)
    await page.getByRole('button', { name: 'Moves', exact: true }).click();
    await expect(page.getByRole('button', { name: /Book$/ })).toHaveCount(5);

    // Reviewed before: the same game opens on its results, without the choice
    await page.reload();
    await paste(page, 'PGN', LEGAL_MATE_PGN);
    await expect(accuracy).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start game review' })).toHaveCount(0);

    // The engine choice is for the best lines only: the review stays, nothing runs again
    await page.getByRole('button', { name: 'Go to the board' }).click();
    await page.getByRole('button', { name: 'Best lines' }).click();
    await page.getByLabel('Engine').selectOption({ label: 'Stockfish 2018 (classic)' });
    await page.waitForTimeout(1000);
    await expect(page.getByRole('button', { name: 'Stop', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Show review results' }).click();
    await expect(accuracy).toBeVisible();

    // The server's rules changed, and it tells so only after the game is open (a slow answer): the cached
    // review shows first, then is dropped, and the game can be reviewed again
    await page.route('**/api/review/version', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      await route.fulfill({ json: { version: 999 } });
    });
    await page.reload();
    await paste(page, 'PGN', LEGAL_MATE_PGN);
    await expect(accuracy).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start game review', disabled: false }).first()).toBeVisible({ timeout: 10_000 });
    await expect(accuracy).toHaveCount(0);
  });

  test('a failed request to the review server is sent again, and Start does not search the game again', async ({ page }) => {
    test.setTimeout(180_000);
    // Counts the engine workers the page starts
    await page.addInitScript(() => {
      const Base = window.Worker;
      const w = window as unknown as { __workers: number; Worker: typeof Worker };
      w.__workers = 0;
      w.Worker = class extends Base {
        constructor(url: string | URL, options?: WorkerOptions) {
          super(url, options);
          w.__workers++;
        }
      };
    });
    const workers = () => page.evaluate(() => (window as unknown as { __workers: number }).__workers);
    // The server is restarting: the request and its one retry fail, the next goes through
    let failures = 2;
    let requests = 0;
    await page.route('**/api/review', (route) => {
      requests++;
      return failures-- > 0 ? route.fulfill({ status: 503, body: 'restarting' }) : route.fallback();
    });
    await page.goto('/analysis');
    await paste(page, 'PGN', LEGAL_MATE_PGN);
    await page.getByRole('button', { name: 'Start game review', disabled: false }).click();
    await expect(page.getByText('Review failed').first()).toBeVisible({ timeout: 150_000 });
    expect(requests).toBe(2);
    const started = await workers();
    // Started again (from the sidebar, then the window's choice): the engine lines are sent at once, no
    // worker searches the game
    await page.getByRole('button', { name: 'Go to the board' }).click();
    await page.getByRole('button', { name: 'Start game review', disabled: false }).click();
    await page.getByRole('button', { name: 'Start game review', disabled: false }).click();
    await expect(page.getByText('Accuracy', { exact: true })).toBeVisible({ timeout: 10_000 });
    expect(requests).toBe(3);
    expect(await workers()).toBe(started);
  });

  test('the engine lines as arrows: extra lines and their evaluations can be turned on', async ({ page }) => {
    await page.goto('/analysis');
    await paste(page, 'PGN', '1. e4 e5 *');
    // While the review's window is over the board the sidebar is shaded, and clicks on it go nowhere
    await expect(page.locator('[data-sidebar-shade]')).toBeVisible();
    await page.getByRole('button', { name: 'Continue without review' }).click();
    await expect(page.locator('[data-sidebar-shade]')).toHaveCount(0);
    const arrows = page.locator('[data-arrows]:visible line');
    const tags = page.locator('[data-arrows]:visible text');
    // By default the best line's arrow alone, without its evaluation
    await expect(arrows).toHaveCount(1, { timeout: 20_000 });
    await expect(tags).toHaveCount(0);
    // The switches are there with the lines collapsed (the default)
    await page.getByRole('switch', { name: 'Show extra lines' }).click();
    await expect(arrows).toHaveCount(3, { timeout: 20_000 });
    // One arrow per line, each with its evaluation as the panel writes it
    await page.getByRole('switch', { name: 'Show evaluation on lines' }).click();
    await expect(tags).toHaveCount(3);
    await expect(tags.first()).toHaveText(/^[+-]?\d+\.\d\d$|^-?M\d+$/);
    // With the arrow off they wait, disabled
    await page.getByRole('switch', { name: 'Show best move arrow' }).click();
    await expect(arrows).toHaveCount(0);
    await expect(page.getByRole('switch', { name: 'Show extra lines' })).toBeDisabled();
  });

  test('with a mate on the board, only the mating lines are shown', async ({ page }) => {
    await page.goto('/analysis');
    // 4.Qxf7# mates; every other move is far worse
    await paste(page, 'FEN', 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4');
    await page.getByRole('switch', { name: 'Show extra lines' }).click();
    await page.getByRole('button', { name: 'Best lines' }).click();
    await expect(page.getByText('Other moves are much worse', { exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('[data-arrows]:visible line')).toHaveCount(1);
  });

  test('a pawn reaching the last rank asks for the piece, above the arrows, and becomes it', async ({ page }) => {
    await page.goto('/analysis');
    await paste(page, 'FEN', '7k/1P6/8/8/8/8/8/4K3 w - - 0 1');
    const arrows = page.locator('[data-arrows]:visible line');
    await expect(arrows).toHaveCount(1, { timeout: 20_000 });
    const square = (name: string) => page.locator(`[data-square="${name}"]:visible`);
    const a = (await square('b7').boundingBox())!;
    const b = (await square('b8').boundingBox())!;
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2 - 10, { steps: 5 });
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 15 });
    await page.mouse.up();
    // The choice is on top: the arrows leave the board meanwhile
    const dialog = page.locator('[title="Choose promotion piece"]:visible');
    await expect(dialog).toBeVisible();
    await expect(arrows).toHaveCount(0);
    await dialog.locator('[data-piece="wN"]').click();
    await expect(dialog).toHaveCount(0);
    await expect(square('b8').locator('[data-piece="wN"]')).toBeVisible();
  });

  test("the players' rows show the pieces each side took, up to the shown move", async ({ page }) => {
    await page.goto('/analysis');
    await paste(page, 'PGN', '1. e4 d5 2. exd5 Qxd5 3. Nc3 *');
    await page.getByRole('button', { name: 'Continue without review' }).click();
    const taken = (color: string) => page.locator(`[data-captured="${color}"]:visible img`);
    await expect(taken('w')).toHaveCount(0);
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    await expect(taken('w')).toHaveCount(1);
    await expect(taken('b')).toHaveCount(1);
    await expect(page.getByRole('img', { name: 'Captured: Pawn', exact: true })).toHaveCount(2);
    await page.keyboard.press('ArrowLeft');
    await expect(taken('b')).toHaveCount(0);
  });

  test("the board's coordinates can't be selected", async ({ page }) => {
    await page.goto('/analysis');
    await paste(page, 'FEN', 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
    // A double click on a corner square, over its letter and digit
    const corner = page.locator('[data-square="h8"]:visible');
    const box = (await corner.boundingBox())!;
    await page.mouse.dblclick(box.x + box.width - 4, box.y + box.height - 4);
    await page.mouse.dblclick(box.x + 4, box.y + 6);
    expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('');
  });

  test('a pasted FEN opens from the side to move', async ({ page }) => {
    await page.goto('/analysis');
    await paste(page, 'FEN', 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2');
    // Black to move: the board is turned, h1 is the first square drawn
    await expect(page.locator('[data-square]:visible').first()).toHaveAttribute('data-square', 'h1');
    await expect(page.locator('[data-square="e5"]:visible [data-piece="bP"]')).toBeVisible();
  });
});

test.describe('move effects', () => {
  test('a step forward plays the big effects, quick steps do not; turned off, only the icon plays', async ({ page }) => {
    test.setTimeout(240_000);
    await page.goto('/analysis');
    await paste(page, 'PGN', OPERA_PGN);
    await page.getByRole('button', { name: 'Start game review', disabled: false }).click();
    await expect(page.getByText('Accuracy', { exact: true })).toBeVisible({ timeout: 200_000 });
    // The sidebar waits under its shade while the results are on the board
    await page.getByRole('button', { name: 'Go to the board' }).click();
    // 10.Nxb5 is a knight's brilliant move: the impact (in place of the earthshake)
    const quaking = page.locator('[data-fx="impact"]');

    // Quick steps to move 18 (light): then a single step forward onto 10.Nxb5 (brilliant) plays the impact
    for (let i = 0; i < 18; i++) await page.getByRole('button', { name: 'Next move' }).click();
    await expect(quaking).toHaveCount(0);
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Next move' }).click();
    await expect(quaking.first()).toBeAttached({ timeout: 2000 });

    // Quick steps back and forth (light): no quake
    await page.waitForTimeout(2500);
    await page.getByRole('button', { name: 'Previous move' }).click();
    await page.getByRole('button', { name: 'Next move' }).click();
    await page.waitForTimeout(300);
    await expect(quaking).toHaveCount(0);

    // Animations off: the icon with its intro stays, no quake even for a normal step
    await openSettings(page);
    await page.getByRole('switch', { name: 'Move animations' }).click();
    await expect(page.getByRole('switch', { name: 'Move animations' })).toHaveAttribute('aria-checked', 'false');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Previous move' }).click();
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Next move' }).click();
    await page.waitForTimeout(300);
    await expect(quaking).toHaveCount(0);
    await expect(page.locator('.mb-intro')).toHaveCount(1);
    await expect(page.getByRole('img', { name: 'Brilliant', exact: true }).first()).toBeVisible();
    // The setting is kept for the next visit
    expect(await page.evaluate(() => localStorage.getItem('fxLevel'))).toBe('"off"');
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('asked once; choosing the animations plays them, and the settings can take it back', async ({ page }) => {
    await page.goto('/');
    const dialog = page.getByRole('dialog', { name: 'Animations are reduced on this device' });
    await expect(dialog).toBeVisible();
    // Before the choice the home game waits for Play, as reduced motion asks
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeAttached();
    await dialog.getByRole('button', { name: 'Show animations' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'force');
    // The game starts by itself now
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();

    // Not asked again; the settings menu has the switch while the device reduces motion
    await page.reload();
    await expect(page.locator('[data-boardid="showcase"]').first()).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await openSettings(page);
    const override = page.getByRole('switch', { name: 'Animations despite reduced motion' });
    await expect(override).toHaveAttribute('aria-checked', 'true');
    await override.click();
    await expect(page.locator('html')).not.toHaveAttribute('data-motion', 'force');
    expect(await page.evaluate(() => localStorage.getItem('motionChoice'))).toBe('"reduce"');
  });
});

test.describe('analysis board', () => {
  test("a player's opening is a link to its line on the openings screen", async ({ page }) => {
    await page.goto('/analysis?lang=ru');
    await page.getByRole('tab', { name: 'PGN' }).click();
    await page.locator('textarea').fill('1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be3 h5 7. a3 a5 *');
    await page.getByRole('button', { name: 'Загрузить', exact: true }).click();
    const card = page.getByRole('region', { name: 'Текущий дебют' }).locator('[aria-live] p').first();

    await page.locator('[data-opening="w"]').getByRole('link').click();
    await expect(page).toHaveURL(/\/openings\?lang=ru$/);
    await expect(card).toHaveText(/^Сицилианская защита: вариант Найдорфа, английская атака/);
    await expect(page.locator('[data-square="e3"]:visible [data-piece="wB"]')).toBeVisible();

    // Back to the same game; the other side's opening, a move shorter, replaces the line
    await page.goBack();
    await expect(page).toHaveURL(/\/analysis\?lang=ru$/);
    await page.locator('[data-opening="b"]').getByRole('link').click();
    await expect(card).toHaveText('Сицилианская защита: вариант НайдорфаB90');
    await expect(page.locator('[data-square="c1"]:visible [data-piece="wB"]')).toBeVisible();
  });

  test('the squares have their letters and numbers, in the other square color', async ({ page }) => {
    await page.goto('/analysis');
    await paste(page, 'PGN', LEGAL_MATE_PGN);
    const label = (square: string, text: string) =>
      page.locator(`[data-square="${square}"]:visible`).getByText(text, { exact: true });
    await expect(label('a1', 'a')).toHaveCSS('color', 'rgb(240, 217, 181)');
    await expect(label('a1', '1')).toHaveCSS('color', 'rgb(240, 217, 181)');
    await expect(label('a8', '8')).toHaveCSS('color', 'rgb(181, 136, 99)');
    await expect(label('h1', 'h')).toHaveCSS('color', 'rgb(181, 136, 99)');
    // Turned over, they are on the other edges (the sidebar waits while the board asks about the review)
    await page.getByRole('button', { name: 'Continue without review' }).click();
    await page.getByRole('button', { name: 'Flip board' }).filter({ visible: true }).click();
    await expect(label('h8', 'h')).toBeVisible();
    await expect(label('h8', '8')).toBeVisible();
    await expect(label('a8', 'a')).toBeVisible();
  });

  test('a dragged move starts a variation, an illegal one is refused', async ({ page }) => {
    await page.goto('/analysis');
    await page.getByRole('tab', { name: 'PGN' }).click();
    await page.getByLabel('Paste a PGN').fill('1. e4 e5 2. Nf3 Nc6');
    await page.getByRole('button', { name: 'Load', exact: true }).click();
    // The board first asks whether to review the game
    await page.getByRole('button', { name: 'Continue without review' }).click();
    const square = (name: string) => page.locator(`[data-square="${name}"]:visible`);
    const drag = async (from: string, to: string) => {
      await square(from).scrollIntoViewIfNeeded();
      const a = (await square(from).boundingBox())!;
      const b = (await square(to).boundingBox())!;
      await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
      await page.mouse.down();
      await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2 - 10, { steps: 5 });
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 15 });
      await page.mouse.up();
    };
    await expect(square('d2').locator('[data-piece="wP"]')).toBeVisible();
    await drag('d2', 'd5');
    await expect(square('d2').locator('[data-piece="wP"]')).toBeVisible();
    await drag('d2', 'd4');
    await expect(square('d4').locator('[data-piece="wP"]')).toBeVisible();
    await expect(page.getByText('Variation', { exact: true }).first()).toBeVisible();
    // Taking it back returns to the game
    await page.keyboard.press('ArrowLeft');
    await expect(square('d2').locator('[data-piece="wP"]')).toBeVisible();
    // So does the button, whatever the variation's length
    await drag('d2', 'd4');
    await drag('d7', 'd5');
    await page.getByRole('button', { name: 'Back to game', exact: true }).click();
    await expect(page.getByText('Variation', { exact: true })).toHaveCount(0);
    await expect(square('d2').locator('[data-piece="wP"]')).toBeVisible();
    await expect(square('d7').locator('[data-piece="bP"]')).toBeVisible();
  });
});

test.describe('play', () => {
  test('the bot answers a move', async ({ page }) => {
    await page.goto('/play');
    // The sidebar first holds only the next game's settings; Start opens the game and hides them
    await expect(page.getByRole('button', { name: 'Resign' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Start', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Resign' })).toBeVisible();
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
    // New game: back to the settings alone
    await page.getByRole('button', { name: 'New game', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Resign' })).toHaveCount(0);
  });

  test('the best lines panel turns the hints on, as on the analysis screen', async ({ page }) => {
    await page.goto('/play');
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    const arrows = page.locator('[data-arrows]:visible line');
    // Off by default: no engine, no arrows, the arrow options wait
    const hints = page.getByRole('switch', { name: 'Show evaluation and best lines' });
    await expect(hints).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByRole('switch', { name: 'Show extra lines' })).toBeDisabled();
    await expect(arrows).toHaveCount(0);
    await hints.click();
    // The best line's arrow alone, without its evaluation, until the switches add the rest
    await expect(arrows).toHaveCount(1, { timeout: 20_000 });
    await expect(page.locator('[data-arrows]:visible text')).toHaveCount(0);
    await page.getByRole('switch', { name: 'Show extra lines' }).click();
    await expect(arrows).toHaveCount(3, { timeout: 20_000 });
    await page.getByRole('switch', { name: 'Show extra lines' }).click();
    await expect(arrows).toHaveCount(1);
    // Choosing the next game: the board waits, without hints; they come back with the game
    await page.getByRole('button', { name: 'New game', exact: true }).click();
    await expect(arrows).toHaveCount(0);
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await expect(arrows).toHaveCount(1, { timeout: 20_000 });
  });

  test('two players at one board: the board turns to the side to move', async ({ page }) => {
    await page.goto('/play');
    await page.getByRole('tab', { name: 'Two players' }).click();
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    const square = (name: string) => page.locator(`[data-square="${name}"]:visible`);
    // Black's side at the bottom: e8 below e1
    const blackAtBottom = async () => (await square('e8').boundingBox())!.y > (await square('e1').boundingBox())!.y;
    expect(await blackAtBottom()).toBe(false);
    await square('e2').click();
    await square('e4').click();
    await expect.poll(blackAtBottom).toBe(true);
    await square('e7').click();
    await square('e5').click();
    await expect.poll(blackAtBottom).toBe(false);
    // Flip board inverts it
    await page.getByRole('button', { name: 'Flip board' }).click();
    await expect.poll(blackAtBottom).toBe(true);
  });

  test('"Analyze game" is not lost when another tab is opened before the analysis has loaded', async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(/\/assets\/App-.*\.js$/, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto('/play');
    await page.getByRole('tab', { name: 'Against yourself' }).click();
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await page.locator('[data-square="e2"]:visible').click();
    await page.locator('[data-square="e4"]:visible').click();
    await page.getByRole('button', { name: 'Analyze game' }).click();
    await expect(page).toHaveURL(/\/analysis$/);
    await page.getByRole('link', { name: 'Play', exact: true }).first().click();
    await expect(page).toHaveURL(/\/play$/);
    release();
    await page.getByRole('link', { name: 'Analysis', exact: true }).first().click();
    await expect(page.getByRole('button', { name: 'Close game' })).toBeVisible();
  });

  test('"Analyze game" opens the game on the analysis screen and starts its review', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/play');
    // The mode applies to the next game
    await page.getByRole('tab', { name: 'Against yourself' }).click();
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    const square = (name: string) => page.locator(`[data-square="${name}"]:visible`);
    // Five moves each: the accuracy shows from five moves per side
    for (const [from, to] of [
      ['e2', 'e4'], ['e7', 'e5'], ['g1', 'f3'], ['b8', 'c6'], ['f1', 'c4'],
      ['f8', 'c5'], ['c2', 'c3'], ['g8', 'f6'], ['d2', 'd3'], ['d7', 'd6'],
    ]) {
      await square(from).click();
      await square(to).click();
    }
    await expect(square('d6').locator('[data-piece="bP"]')).toBeVisible();
    await page.getByRole('button', { name: 'Analyze game' }).click();
    await expect(page).toHaveURL(/\/analysis$/);
    // Running at once, without pressing Start (the sidebar's waits, disabled); then it finishes
    await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start game review', disabled: true })).toBeVisible();
    await expect(page.getByText('Accuracy', { exact: true })).toBeAttached({ timeout: 100_000 });
  });
});

test.describe('desktop', () => {
  test('a clicked or dragged piece marks its target squares', async ({ page }) => {
    await page.goto('/play');
    // The sidebar first holds only the next game's settings; Start opens the board
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    const square = (name: string) => page.locator(`[data-square="${name}"]:visible`);
    const marked = (name: string) => page.locator(`[data-square="${name}"]:visible [style*="radial-gradient"]`);
    await expect(square('g1').locator('[data-piece="wN"]')).toBeVisible();
    // Dragging marks, dropping on a wrong square clears
    const at = async (name: string) => {
      const box = (await square(name).boundingBox())!;
      return [box.x + box.width / 2, box.y + box.height / 2] as const;
    };
    const [x, y] = await at('g1');
    const [x2, y2] = await at('g5');
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y - 10, { steps: 5 });
    await page.mouse.move(x2, y2, { steps: 10 });
    await expect(marked('f3')).toHaveCount(1);
    await expect(marked('h3')).toHaveCount(1);
    await page.mouse.up();
    await expect(marked('f3')).toHaveCount(0);
    // Two clicks move
    await square('g1').click();
    await expect(marked('f3')).toHaveCount(1);
    await square('f3').click();
    await expect(square('f3').locator('[data-piece="wN"]')).toBeVisible();
    await expect(marked('h3')).toHaveCount(0);
  });
});

test.describe('sound', () => {
  type Win = Window & { __cues: string[]; __contexts: number };
  test.beforeEach(async ({ page }) => {
    // Records what is started on the real audio context (synth.ts names the buffers)
    await page.addInitScript(() => {
      const w = window as unknown as Win;
      w.__cues = [];
      w.__contexts = 0;
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        const cue = (this.buffer as unknown as { cue?: string })?.cue;
        if (cue) w.__cues.push(cue);
        return start.apply(this, args as []);
      };
      const Original = window.AudioContext;
      window.AudioContext = class extends Original {
        constructor(options?: AudioContextOptions) {
          super(options);
          w.__contexts++;
        }
      };
    });
  });
  const taken = (page: Page) => page.evaluate(() => (window as unknown as Win).__cues.splice(0));
  const contexts = (page: Page) => page.evaluate(() => (window as unknown as Win).__contexts);
  const load = async (page: Page, pgn: string) => {
    await page.getByRole('tab', { name: 'PGN' }).click();
    await page.getByLabel('Paste a PGN').fill(pgn);
    await page.getByRole('button', { name: 'Load', exact: true }).click();
    // The sidebar waits under its shade while the board asks about the review
    await page.getByRole('button', { name: 'Continue without review' }).click();
    // The sounds are made while the page is idle
    await page.waitForTimeout(2500);
  };

  test('moves, captures, the end; a flip is silent; the switch mutes and is remembered', async ({ page }) => {
    await page.goto('/analysis');
    expect(await contexts(page)).toBe(0);
    await load(page, '1. e4 d5 2. exd5 e5 3. dxe6 Bb4 4. exf7+ Ke7 5. fxg8=Q 1-0');
    expect(await taken(page)).toEqual([]);
    const next = page.getByRole('button', { name: 'Next move' });
    const heard = async () => {
      await page.waitForTimeout(450);
      return taken(page);
    };
    for (const cues of [['move'], ['move'], ['capture'], ['move'], ['capture'], ['move'], ['capture'], ['move'], ['capture', 'end']]) {
      await next.click();
      expect(await heard()).toEqual(cues);
    }
    await page.getByRole('button', { name: 'Previous move' }).click();
    expect(await heard()).toEqual(['move']);
    await page.getByRole('button', { name: 'Flip board' }).click();
    expect(await heard()).toEqual([]);
    const sounds = page.getByRole('switch', { name: 'Sounds' });
    await openSettings(page);
    await sounds.click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Previous move' }).click();
    expect(await heard()).toEqual([]);
    await page.reload();
    await openSettings(page);
    await expect(sounds).toHaveAttribute('aria-checked', 'false');
    await page.keyboard.press('Escape');
    await load(page, '1. e4 e5');
    await next.click();
    expect(await heard()).toEqual([]);
    expect(await contexts(page)).toBe(0);
  });

  test('playing: one sound per move, the end after resigning, the start of a new game', async ({ page }) => {
    await page.goto('/play');
    await page.getByRole('tab', { name: 'Against the bot' }).click();
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await page.waitForTimeout(2500);
    await taken(page);
    const square = (name: string) => page.locator(`[data-square="${name}"]:visible`);
    await square('e2').click();
    await square('e4').click();
    await expect(page.getByText('Your move')).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(500);
    expect((await taken(page)).length).toBe(2); // yours and the bot's reply
    await page.getByRole('button', { name: 'Resign' }).click();
    await page.waitForTimeout(300);
    expect(await taken(page)).toEqual(['loss']);
    // Looking through the finished game doesn't end it again
    await page.getByRole('button', { name: 'Previous move' }).filter({ visible: true }).click();
    await page.getByRole('button', { name: 'Next move' }).filter({ visible: true }).click();
    await page.waitForTimeout(300);
    expect(await taken(page)).not.toContain('loss');
    // A new game sounds its start
    await page.getByRole('button', { name: 'New game', exact: true }).click();
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await page.waitForTimeout(300);
    expect(await taken(page)).toEqual(['start']);
  });

  test('Already Dead: the cut alone, without the voices and the stamps', async ({ page }) => {
    test.skip(DEAD_SPOKEN, 'the spoken version plays');
    await page.goto('/animations');
    const card = page.locator('article[data-demo="dead"]');
    await card.scrollIntoViewIfNeeded();
    await card.getByRole('button', { name: 'Play', exact: true }).click();
    await page.waitForTimeout(1500);
    const cues = await taken(page);
    expect(cues).toContain('brush');
    for (const cue of ['deadVoice', 'nani', 'stamp']) expect(cues).not.toContain(cue);
  });

  test('Already Dead: the voices and every stamp are heard, none cut off before it starts', async ({ page }) => {
    test.skip(!DEAD_SPOKEN, 'the cut alone plays');
    // Records the sounds stopped early (a voice pushed out by sounds scheduled after it)
    await page.addInitScript(() => {
      const w = window as unknown as { __stopped: string[] };
      w.__stopped = [];
      const stop = AudioBufferSourceNode.prototype.stop;
      AudioBufferSourceNode.prototype.stop = function (...args) {
        const cue = (this.buffer as unknown as { cue?: string })?.cue;
        if (cue) w.__stopped.push(cue);
        return stop.apply(this, args as []);
      };
    });
    await page.goto('/animations');
    const card = page.locator('article[data-demo="dead"]');
    await card.scrollIntoViewIfNeeded();
    await card.getByRole('button', { name: 'Play', exact: true }).click();
    await page.waitForTimeout(3500);
    const cues = await taken(page);
    expect(cues).toContain('deadVoice');
    expect(cues).toContain('nani');
    expect(cues.filter((cue) => cue === 'stamp')).toHaveLength(10);
    // Still playing (the stroke is to come): nothing stopped early
    expect(await page.evaluate(() => (window as unknown as { __stopped: string[] }).__stopped)).toEqual([]);
  });

  test('home page: silent until asked, then the moves and their effects', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto('/');
    await page.getByRole('button', { name: 'Pause' }).click();
    const next = page.getByRole('button', { name: 'Next move' }).filter({ visible: true });
    await next.click();
    await page.waitForTimeout(500);
    expect(await contexts(page)).toBe(0);
    const sound = page.getByRole('button', { name: 'Sound', exact: true });
    await sound.click();
    await expect(sound).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(2500);
    // 5.Nxe5, the brilliant queen sacrifice (a capture, by a knight: the impact, no earthshake), then
    // 5...Bxd1, the blunder (a capture too)
    while ((await page.getByText('5. Nxe5', { exact: true }).count()) === 0) {
      await taken(page);
      await next.click();
      await page.waitForTimeout(400);
    }
    expect((await taken(page)).sort()).toEqual(['brilliant', 'capture', 'dash', 'impact']);
    await next.click();
    await page.waitForTimeout(400);
    // The impact ended with its move; the blunder brings its own
    expect((await taken(page)).sort()).toEqual(['barrier', 'blunder', 'capture']);
    // Nothing more once the effects are over
    await page.waitForTimeout(300);
    expect(await taken(page)).toEqual([]);
  });
});

test.describe('touch screens', () => {
  // A phone: touch events and a coarse pointer, where pieces also move in two taps
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test('a finger drags a piece on the Play board right after Start', async ({ page }) => {
    await page.goto('/play');
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    const square = (name: string) => page.locator(`[data-square="${name}"]:visible`);
    await expect(square('e2').locator('[data-piece="wP"]')).toBeVisible();
    const center = async (name: string) => {
      const box = (await square(name).boundingBox())!;
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    const from = await center('e2');
    const to = await center('e4');
    // A real finger through the browser's input (the board uses react-dnd's touch backend)
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    for (let i = 1; i <= 15; i++) {
      const point = { x: from.x + ((to.x - from.x) * i) / 15, y: from.y + ((to.y - from.y) * i) / 15 };
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(square('e4').locator('[data-piece="wP"]')).toBeVisible();
  });

  test('two taps move a piece: select it (its targets marked), then tap the square', async ({ page }) => {
    await page.goto('/play');
    // The sidebar first holds only the next game's settings; Start opens the board
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    const square = (name: string) => page.locator(`[data-square="${name}"]:visible`);
    // react-chessboard puts a square's custom style on an element inside it
    const marked = (name: string) => page.locator(`[data-square="${name}"]:visible [style*="radial-gradient"]`);
    await expect(square('g1').locator('[data-piece="wN"]')).toBeVisible();
    await square('g1').tap();
    // The knight's targets get a dot; tapping one moves it
    await expect(marked('f3')).toHaveCount(1);
    await expect(marked('h3')).toHaveCount(1);
    await square('f3').tap();
    await expect(square('f3').locator('[data-piece="wN"]')).toBeVisible();
    await expect(marked('h3')).toHaveCount(0);

    // On the analysis board too (a variation from a pasted game)
    await page.goto('/analysis');
    await page.getByRole('tab', { name: 'PGN' }).click();
    await page.getByLabel('Paste a PGN').fill('1. e4 e5 *');
    await page.getByRole('button', { name: 'Load', exact: true }).click();
    // The sidebar waits under its shade while the board asks about the review
    await page.getByRole('button', { name: 'Continue without review' }).click();
    await page.getByRole('button', { name: 'Last move' }).click();
    await square('g1').tap();
    await square('f3').tap();
    await expect(square('f3').locator('[data-piece="wN"]')).toBeVisible();
    await expect(page.getByText('Variation', { exact: true })).toBeVisible();
  });

  test('a real finger moves a little while tapping: the piece stays selected, and a capture works', async ({ page }) => {
    const square = (name: string) => page.locator(`[data-square="${name}"]:visible`);
    const marked = (name: string) => page.locator(`[data-square="${name}"]:visible [style*="radial-gradient"]`);
    // A tap as Safari on iOS delivers it: the finger drifts 2 px before lifting, every touchmove reaches
    // the page (Chromium hides moves this small), and the click follows only if touchend wasn't cancelled.
    // The board's touch backend starts a drag on any move, so this tap used to lose its piece.
    const shakyTap = async (name: string) => {
      const box = (await square(name).boundingBox())!;
      await page.evaluate(
        ({ x, y }) => {
          const target = document.elementFromPoint(x, y)!;
          const fire = (type: string, dx: number, ended = false) => {
            const touch = new Touch({ identifier: 1, target, clientX: x + dx, clientY: y });
            const touches = ended ? [] : [touch];
            const event = new TouchEvent(type, { bubbles: true, cancelable: true, touches, targetTouches: touches, changedTouches: [touch] });
            target.dispatchEvent(event);
            return event.defaultPrevented;
          };
          fire('touchstart', 0);
          fire('touchmove', 1);
          fire('touchmove', 2);
          if (!fire('touchend', 2, true)) target.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x, clientY: y }));
        },
        { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      );
    };

    await page.goto('/play');
    // The sidebar first holds only the next game's settings; Start opens the board
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await expect(square('g1').locator('[data-piece="wN"]')).toBeVisible();
    await shakyTap('g1');
    await expect(marked('f3')).toHaveCount(1);
    await shakyTap('f3');
    await expect(square('f3').locator('[data-piece="wN"]')).toBeVisible();

    // Taking a piece: the shaky tap lands on the opponent's pawn
    await page.goto('/analysis');
    await page.getByRole('tab', { name: 'PGN' }).click();
    await page.getByLabel('Paste a PGN').fill('1. e4 d5 *');
    await page.getByRole('button', { name: 'Load', exact: true }).click();
    // The sidebar waits under its shade while the board asks about the review
    await page.getByRole('button', { name: 'Continue without review' }).click();
    await page.getByRole('button', { name: 'Last move' }).click();
    await expect(square('d5').locator('[data-piece="bP"]')).toBeVisible();
    await shakyTap('e4');
    await expect(marked('d5')).toHaveCount(1);
    await shakyTap('d5');
    await expect(square('d5').locator('[data-piece="wP"]')).toBeVisible();
    await expect(page.getByText('Variation', { exact: true })).toBeVisible();
  });

  test('a finger that misses a target by less than half a square still moves there', async ({ page }) => {
    const square = (name: string) => page.locator(`[data-square="${name}"]:visible`);
    // Tap a square at a share of its width and height from its top left corner
    const tapAt = async (name: string, fx: number, fy: number) => {
      const box = (await square(name).boundingBox())!;
      await page.touchscreen.tap(box.x + box.width * fx, box.y + box.height * fy);
    };
    await page.goto('/play');
    // The sidebar first holds only the next game's settings; Start opens the board
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await expect(square('e2').locator('[data-piece="wP"]')).toBeVisible();
    // e5 just above e4, the pawn's target
    await square('e2').tap();
    await tapAt('e5', 0.5, 0.8);
    await expect(square('e4').locator('[data-piece="wP"]')).toBeVisible();

    // The bot's reply puts a black piece on ranks 3–6
    await page.waitForFunction(() =>
      [...document.querySelectorAll('[data-square] [data-piece^="b"]')].some((piece) =>
        /[3-6]$/.test(piece.closest('[data-square]')!.getAttribute('data-square')!)
      )
    );
    // g3 is between the knight's targets f3 and h3: its middle is as far from both (no move, the
    // selection clears), its left part is f3's
    await square('g1').tap();
    await tapAt('g3', 0.5, 0.5);
    await expect(square('g1').locator('[data-piece="wN"]')).toBeVisible();
    await square('g1').tap();
    await tapAt('g3', 0.2, 0.5);
    await expect(square('f3').locator('[data-piece="wN"]')).toBeVisible();
  });
});
