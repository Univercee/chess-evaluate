// Renders the social media files from the brand templates, with real boards and move effects
// captured from the built site (Morphy's Opera Game on the home page, see src/landing/).
//
//   npm run build && node brand/render.mjs           # frames, images and videos
//   node brand/render.mjs images                     # frames and images only
//   node brand/render.mjs gif && python brand/tools/make_gif.py   # animated posts (GIF, and MP4 with ffmpeg)
//   node brand/render.mjs posts                      # post images into posts/ (promo.png)
//
// Output: brand/social/_frames (board captures), brand/social/{telegram,vk,video,og}/*.png and
// brand/social/video/*.webm. Runs its own static server on PORT and stops it.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const OUT = join(HERE, "social");
/** Ready posts, at the repository root and not in git (brand/tools/make_gif.py writes there too) */
const POSTS = join(ROOT, "posts");
const PORT = 4331;
const SITE = `http://127.0.0.1:${PORT}`;
const URL_TEXT = "checkblade.ru";
const only = process.argv[2];

/** Plies of the Opera Game: 9...b5 blunder, 10.Nxb5 brilliant, 17.Rd8# only move (the iaido cut) */
const MOMENTS = {
  blunder: { ply: 18, at: 700 },
  brilliant: { ply: 19, at: 560 },
  // After the badge has left the square: the rook stands whole over its cut square
  only: { ply: 33, at: 900 },
};

const mkdir = (dir) => mkdirSync(dir, { recursive: true });

/** The home page's showcase, paused at the start, in Russian */
async function openShowcase(page) {
  await page.goto(`${SITE}/?lang=ru`);
  const restart = page.getByRole("button", { name: "Сначала" });
  await restart.scrollIntoViewIfNeeded();
  await restart.click();
  await page.getByRole("button", { name: "Пауза" }).click();
  return page.getByRole("button", { name: "Следующий ход" });
}

/** The board with room around it for effects that reach past its edges */
async function boardClip(page, margin) {
  const box = await page.locator('[data-boardid="showcase"]').first().boundingBox();
  // Little room below: the site's caption of the move sits there
  const below = 6;
  return { x: box.x - margin, y: box.y - margin, width: box.width + 2 * margin, height: box.height + margin + below };
}

async function captureFrames(browser) {
  mkdir(join(OUT, "_frames"));
  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 2 });
  for (const [name, { ply, at }] of Object.entries(MOMENTS)) {
    const next = await openShowcase(page);
    for (let i = 1; i < ply; i++) await next.click();
    await page.waitForTimeout(700);
    await next.click();
    await page.waitForTimeout(at);
    await page.screenshot({ path: join(OUT, "_frames", `${name}.png`), clip: await boardClip(page, 40) });
    // The settled position after the move, for calmer layouts
    await page.waitForTimeout(2600);
    await page.screenshot({ path: join(OUT, "_frames", `${name}-after.png`), clip: await boardClip(page, 40) });
  }
  await page.close();
}

/** Every image: template parameters and size */
const IMAGES = [
  { file: "telegram/avatar.png", w: 640, h: 640, layout: "avatar" },
  { file: "vk/avatar.png", w: 400, h: 400, layout: "avatar" },
  { file: "youtube/avatar.png", w: 800, h: 800, layout: "avatar" },
  { file: "tiktok/avatar.png", w: 720, h: 720, layout: "avatar" },
  // App icon for the TikTok developer app (and other developer portals): 1024 square, full bleed
  { file: "tiktok/app-icon.png", w: 1024, h: 1024, layout: "avatar" },
  { file: "instagram/avatar.png", w: 1080, h: 1080, layout: "avatar" },
  {
    file: "youtube/banner.png",
    w: 2560,
    h: 1440,
    layout: "banner",
    // 17.Rd8#, the Opera Game's last move: the only move, the iaido cut
    frame: "only",
    title: "Анимированный разбор шахматных партий",
    text: "Импорт с Chess.com и Lichess, Stockfish в браузере, каждый ход с оценкой",
  },
  // The banner as a square post, into posts/ with the animated ones
  {
    file: "promo.png",
    out: POSTS,
    w: 1080,
    h: 1080,
    layout: "promo",
    frame: "only",
    title: "Анимированный разбор шахматных партий",
  },
  // Instagram highlights: move of the day, brilliant moves, blunders
  { file: "instagram/highlight-day.png", w: 1080, h: 1920, layout: "highlight" },
  { file: "instagram/highlight-brilliant.png", w: 1080, h: 1920, layout: "highlight", kind: "brilliant", symbol: "!!" },
  { file: "instagram/highlight-blunder.png", w: 1080, h: 1920, layout: "highlight", kind: "blunder", symbol: "??" },
  {
    file: "vk/cover.png",
    w: 1920,
    h: 768,
    layout: "cover",
    frame: "brilliant",
    title: "Анимированный разбор шахматных партий",
    text: "Импорт с Chess.com и Lichess, Stockfish в браузере, каждый ход с оценкой",
  },
  ...Object.entries({
    brilliant: { title: "Блестящий ход", text: "10.Nxb5 — Морфи отдаёт коня, чтобы вскрыть линии. Доска вздрагивает от удара.", eyebrow: "Ход дня" },
    blunder: { title: "Зевок", text: "9...b5 — пешка вперёд, и атаку Морфи уже не остановить.", eyebrow: "Ход дня" },
    only: { title: "Единственный ход", text: "17.Rd8# — один удар по вертикали d, и партия окончена.", eyebrow: "Ход дня" },
  }).flatMap(([kind, t]) => [
    { file: `telegram/post-${kind}.png`, w: 1080, h: 1350, layout: "post", kind, frame: kind, ...t },
    { file: `vk/post-${kind}.png`, w: 1080, h: 1080, layout: "square", kind, frame: kind, ...t },
  ]),
  { file: "video/cover-brilliant.png", w: 1080, h: 1920, layout: "video", kind: "brilliant", frame: "brilliant", eyebrow: "Блестящий ход", title: "Три жертвы Морфи" },
  { file: "video/cover-blunder.png", w: 1080, h: 1920, layout: "video", kind: "blunder", frame: "blunder", eyebrow: "Зевок", title: "Ход, который стоил партии" },
  { file: "video/cover-only.png", w: 1080, h: 1920, layout: "video", kind: "only", frame: "only", eyebrow: "Единственный ход", title: "Иайдо: один удар" },
  // Link previews, one per site language: og-image.png (English, the default), og-image.ru.png,
  // og-image.zh.png; copied to public/ (seo-plugin.js picks the page language's)
  ...Object.entries({
    en: { title: "Animated chess game review", text: "Stockfish in your browser · Chess.com and Lichess · free" },
    ru: { title: "Анимированный разбор шахматных партий", text: "Stockfish в браузере · Chess.com и Lichess · бесплатно" },
    zh: { title: "国际象棋动画复盘", text: "浏览器中的 Stockfish · Chess.com 和 Lichess · 免费" },
  }).map(([lang, t]) => ({
    file: `og/og-image${lang === "en" ? "" : `.${lang}`}.png`,
    w: 1200,
    h: 630,
    layout: "og",
    frame: "only-after",
    lang,
    ...t,
  })),
];

async function renderImages(browser) {
  const template = pathToFileURL(join(HERE, "templates", "social.html")).href;
  for (const { file, w, h, out = OUT, ...params } of IMAGES.filter((image) => only !== "posts" || image.out === POSTS)) {
    mkdir(join(out, dirname(file)));
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    const query = new URLSearchParams({ ...params, w: String(w), h: String(h), url: URL_TEXT });
    await page.goto(`${template}?${query}`);
    await page.waitForSelector("body[data-ready='1']");
    await page.screenshot({ path: join(out, file) });
    await page.close();
    console.log("image", file, `${w}×${h}`);
  }
}

/**
 * Branded framing for the recordings: everything on the page is hidden but the showcase board's
 * card, fixed in the middle of the frame; the title above, the move's caption under the board, the
 * address at the bottom. The layout is 540 × 960 CSS px, zoomed 2× into the 1080 × 1920 frame.
 */
function videoCss(fontsCss, color) {
  return `${fontsCss}
    html { zoom: 2; background: #0B0F17; }
    body { background: #0B0F17 !important; overflow: hidden !important; }
    body * { visibility: hidden; }
    #cb-card, #cb-card *, #cb-top, #cb-top *, #cb-bottom, #cb-intro, #cb-intro * { visibility: visible; }
    #cb-card { position: fixed !important; left: 50%; top: 250px; transform: translateX(-50%); width: 500px; margin: 0 !important;
      background: transparent !important; border: 0 !important; padding: 0 !important; z-index: 40; }
    /* The step buttons and the game's title stay hidden; the move's caption shows */
    #cb-card button, #cb-card button *, #cb-card p.text-xs { visibility: hidden !important; }
    #cb-card p[aria-live] { font: 600 18px 'Manrope'; }
    #cb-top { position: fixed; top: 54px; left: 0; right: 0; text-align: center; z-index: 50; }
    #cb-top img { height: 34px; display: block; margin: 0 auto; }
    #cb-top .e { font: 600 16px 'Tektur'; letter-spacing: .18em; text-transform: uppercase; color: ${color}; margin-top: 34px; }
    #cb-top .t { font: 800 30px/1.1 'Tektur'; color: #EEE7D7; margin: 10px 24px 0; white-space: nowrap; }
    #cb-bottom { position: fixed; bottom: 56px; left: 0; right: 0; text-align: center; font: 600 17px 'Tektur'; letter-spacing: .08em; color: #9AA3B2; z-index: 50; }
    #cb-intro { position: fixed; inset: 0; background: #0B0F17; z-index: 60; display: flex; align-items: center; justify-content: center; transition: opacity .5s; }
    #cb-intro img { width: 72%; }`;
}

/** One recorded clip: hidden behind the logo while it steps to the start, then the moves at a normal pace */
async function recordClip(browser, logo, fontsCss, { name, from, plies, eyebrow, title, color }) {
  const dir = join(OUT, "video");
  mkdir(dir);
  const context = await browser.newContext({
    viewport: { width: 1080, height: 1920 },
    recordVideo: { dir, size: { width: 1080, height: 1920 } },
  });
  const page = await context.newPage();
  await page.goto(`${SITE}/?lang=ru`);
  // The board appears once its frame has been measured
  await page.waitForSelector('[data-boardid="showcase"]');
  await page.addStyleTag({ content: videoCss(fontsCss, color) });
  await page.evaluate(
    ({ logo, eyebrow, title, url }) => {
      const board = document.querySelector('[data-boardid="showcase"]');
      board.closest(".rounded-xl").id = "cb-card";
      const top = Object.assign(document.createElement("div"), { id: "cb-top" });
      top.innerHTML = `<img src="${logo}"><div class="e">${eyebrow}</div><div class="t">${title}</div>`;
      const bottom = Object.assign(document.createElement("div"), { id: "cb-bottom", textContent: url });
      const intro = Object.assign(document.createElement("div"), { id: "cb-intro" });
      intro.innerHTML = `<img src="${logo}">`;
      document.body.append(top, bottom, intro);
    },
    { logo, eyebrow, title, url: URL_TEXT }
  );
  // The buttons are hidden: click them programmatically
  const press = (label) => page.getByRole("button", { name: label, includeHidden: true }).dispatchEvent("click");
  await press("Сначала");
  await page.waitForTimeout(100);
  await press("Пауза");
  for (let i = 0; i < from; i++) await press("Следующий ход");
  await page.waitForTimeout(1400);
  await page.evaluate(() => (document.getElementById("cb-intro").style.opacity = "0"));
  await page.waitForTimeout(900);
  for (let i = 0; i < plies; i++) {
    await press("Следующий ход");
    await page.waitForTimeout(1900);
  }
  await page.waitForTimeout(1500);
  const video = page.video();
  await context.close();
  renameSync(await video.path(), join(dir, `${name}.webm`));
  console.log("video", `video/${name}.webm`);
}

async function renderVideos(browser) {
  const font = (file, family) =>
    `@font-face { font-family: '${family}'; src: url(data:font/ttf;base64,${readFileSync(join(HERE, "fonts", file)).toString("base64")}); font-weight: 100 900; }`;
  const fontsCss = font("Tektur.ttf", "Tektur") + font("Manrope.ttf", "Manrope");
  const logo = `data:image/svg+xml;base64,${readFileSync(join(HERE, "logo", "lockup-dark.svg")).toString("base64")}`;
  const clips = [
    { name: "brilliant", from: 17, plies: 16, eyebrow: "Блестящий ход", title: "Три жертвы Морфи", color: "#1BACA6" },
    { name: "blunder", from: 14, plies: 6, eyebrow: "Зевок", title: "Ход, который стоил партии", color: "#EF5B5B" },
    { name: "only", from: 29, plies: 4, eyebrow: "Единственный ход", title: "Иайдо: один удар", color: "#4FA6EE" },
  ];
  for (const clip of clips) await recordClip(browser, logo, fontsCss, clip);

}

/**
 * Square post layout for the animated posts: 540 × 540 CSS px, zoomed 2× into 1080 × 1080. The
 * logo and the move's class on top, the board in the middle, the site's caption of the move under
 * it, the address at the bottom.
 */
function postCss(fontsCss, color) {
  return `${fontsCss}
    html { zoom: 2; background: #0B0F17; }
    body { background: #0B0F17 !important; overflow: hidden !important; }
    body * { visibility: hidden; }
    #cb-card, #cb-card *, #cb-top, #cb-top *, #cb-bottom { visibility: visible; }
    #cb-card { position: fixed !important; left: 50%; top: 84px; transform: translateX(-50%); width: 372px; margin: 0 !important;
      background: transparent !important; border: 0 !important; padding: 0 !important; z-index: 40; }
    #cb-card button, #cb-card button *, #cb-card p.text-xs { visibility: hidden !important; }
    #cb-card p[aria-live] { font: 600 14px 'Manrope'; }
    #cb-top { position: fixed; top: 22px; left: 28px; right: 28px; display: flex; align-items: center; justify-content: space-between; z-index: 50; }
    #cb-top img { height: 24px; }
    #cb-top .e { font: 700 15px 'Tektur'; color: ${color}; }
    #cb-bottom { position: fixed; bottom: 16px; left: 0; right: 0; text-align: center; font: 600 13px 'Tektur'; letter-spacing: .08em; color: #9AA3B2; z-index: 50; }`;
}

/**
 * Frames of an animated post, for brand/tools/make_gif.py: the moves played at a normal pace on the
 * home page's showcase (the real effects), captured by Chromium's screencast with their times, into
 * brand/social/_gif/<name>/ (frame PNGs and frames.json).
 */
async function recordGifFrames(browser, logo, fontsCss, { name, from, steps, holdMs, label, color }) {
  const dir = join(OUT, "_gif", name);
  rmSync(dir, { recursive: true, force: true });
  mkdir(dir);
  const page = await browser.newPage({ viewport: { width: 1080, height: 1080 } });
  await page.goto(`${SITE}/?lang=ru`);
  await page.waitForSelector('[data-boardid="showcase"]');
  await page.addStyleTag({ content: postCss(fontsCss, color) });
  await page.evaluate(
    ({ logo, label, url }) => {
      const board = document.querySelector('[data-boardid="showcase"]');
      board.closest(".rounded-xl").id = "cb-card";
      const top = Object.assign(document.createElement("div"), { id: "cb-top" });
      top.innerHTML = `<img src="${logo}"><div class="e">${label}</div>`;
      const bottom = Object.assign(document.createElement("div"), { id: "cb-bottom", textContent: url });
      document.body.append(top, bottom);
    },
    { logo, label, url: URL_TEXT }
  );
  const press = (label) => page.getByRole("button", { name: label, includeHidden: true }).dispatchEvent("click");
  await press("Сначала");
  await page.waitForTimeout(100);
  await press("Пауза");
  for (let i = 0; i < from; i++) await press("Следующий ход");
  await page.waitForTimeout(1500);

  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    frames.push({ data, t: metadata.timestamp });
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "png", maxWidth: 1080, maxHeight: 1080, everyNthFrame: 1 });
  await page.waitForTimeout(700);
  for (const wait of steps) {
    await press("Следующий ход");
    await page.waitForTimeout(wait);
  }
  await page.waitForTimeout(holdMs);
  await cdp.send("Page.stopScreencast");
  await page.close();

  const start = frames[0].t;
  const index = frames.map((frame, i) => {
    const file = `f${String(i).padStart(4, "0")}.png`;
    writeFileSync(join(dir, file), Buffer.from(frame.data, "base64"));
    return { file, ms: Math.round((frame.t - start) * 1000) };
  });
  const lengthMs = index.at(-1).ms + holdMs;
  writeFileSync(join(dir, "frames.json"), JSON.stringify({ lengthMs, frames: index }, null, 1));
  console.log("gif frames", `_gif/${name}`, `${index.length} frames, ${lengthMs} ms`);
}

async function renderGifFrames(browser) {
  const font = (file, family) =>
    `@font-face { font-family: '${family}'; src: url(data:font/ttf;base64,${readFileSync(join(HERE, "fonts", file)).toString("base64")}); font-weight: 100 900; }`;
  const fontsCss = font("Tektur.ttf", "Tektur") + font("Manrope.ttf", "Manrope");
  const logo = `data:image/svg+xml;base64,${readFileSync(join(HERE, "logo", "lockup-dark.svg")).toString("base64")}`;
  // The end of the Opera Game: 16.Qb8+! (brilliant, the board shakes), 16...Nxb8, 17.Rd8# (the only
  // move, the iaido cut)
  await recordGifFrames(browser, logo, fontsCss, { name: "only", from: 30, steps: [1900, 1100, 3600], holdMs: 1200, label: "«Оперная партия»", color: "#5CC8FF" });
}

const server = spawn(process.execPath, [join(ROOT, "e2e", "static-server.mjs"), join(ROOT, "dist"), String(PORT)], { stdio: "ignore" });
try {
  await new Promise((resolve) => setTimeout(resolve, 800));
  // File templates load the brand fonts from disk
  const browser = await chromium.launch({ args: ["--allow-file-access-from-files"] });
  if (only === "gif") {
    await renderGifFrames(browser);
  } else if (only === "posts") {
    // The post images only, from the board captures already in social/_frames
    await renderImages(browser);
  } else {
    await captureFrames(browser);
    await renderImages(browser);
    if (only !== "images") await renderVideos(browser);
  }
  await browser.close();
} finally {
  server.kill();
}
