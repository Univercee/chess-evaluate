// The teaser: the only move, a brilliant move and a blunder of the Opera Game, 1080×1920, 60 fps,
// with the site's own effects and sounds. Needs ffmpeg in PATH.
//
//   npm run build && node brand/teaser.mjs [dist folder]     # → posts/teaser.mp4, posts/teaser-cover.png
//
// Rendered frame by frame on a virtual clock (timers by Playwright's clock, CSS and Web Animations by
// hand), so no frame is dropped however slow the machine is. The sound is made by src/sound/synth.ts
// and mixed at the times the site plays it.
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright-core";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const DIST = resolve(process.argv[2] ?? join(ROOT, "dist"));
const POSTS = join(ROOT, "posts");
const PORT = 4332;
const FPS = 60;
const TMP = mkdtempSync(join(tmpdir(), "cb-teaser-"));

/** The last scene's sound (the cue "only"), and its two rings (src/sound/synth.ts): the texts come with them */
const RINGS = [0.34, 0.5];
/** A text takes time to fade in, a ring is heard at once: the sound comes this much after the text starts */
const SOUND_LAG = 0.08;
const OUTRO_SOUND = RINGS[0] - 0.04 + SOUND_LAG;

/** Seconds. `ply`: the move of the Opera Game shown; `at`: when it is played in the scene */
const SCENES = [
  { kind: "intro", length: 1.5 },
  { kind: "only", ply: 33, at: 0.75, length: 4.1, title: "Единственный ход", color: "#4FA6EE" },
  { kind: "brilliant", ply: 31, at: 0.75, length: 3.3, title: "Блестящий ход", color: "#1BACA6" },
  { kind: "blunder", ply: 18, at: 0.75, length: 3.1, title: "Зевок", color: "#EF5B5B" },
  { kind: "outro", length: 2.8 },
];
let total = 0;
for (const scene of SCENES) {
  scene.start = total;
  total += scene.length;
}

const font = (file, family) =>
  `@font-face { font-family: '${family}'; src: url(data:font/ttf;base64,${readFileSync(join(HERE, "fonts", file)).toString("base64")}); font-weight: 100 900; }`;
const FONTS = font("Tektur.ttf", "Tektur") + font("Manrope.ttf", "Manrope");
const svg = (name) => `data:image/svg+xml;base64,${readFileSync(join(HERE, "logo", name)).toString("base64")}`;
const LOCKUP = svg("lockup-dark.svg");
const MARK = svg("mark-dark.svg");

// 540 × 960 CSS px at 2×. Text stays out of the top 110 px and the bottom 100 px (the apps' own UI)
const CSS = `${FONTS}
  html, body { background: #0B0F17 !important; overflow: hidden !important; }
  body * { visibility: hidden; }
  #cb, #cb *, #cb-card, #cb-card * { visibility: visible; }
  #cb-card { position: fixed !important; left: 30px; top: 322px; width: 480px; margin: 0 !important; background: transparent !important;
    border: 0 !important; padding: 0 !important; z-index: 40; box-shadow: none !important; }
  #cb-card button, #cb-card button *, #cb-card p, #cb-card p * { visibility: hidden !important; }
  #cb { position: fixed; inset: 0; z-index: 50; pointer-events: none; font-family: Tektur; text-align: center; color: #EEE7D7; }
  #cb > * { position: absolute; left: 0; right: 0; }
  #cb .logo { top: 112px; height: 30px; margin: 0 auto; }
  #cb .title { top: 188px; font-size: 44px; line-height: 1.1; font-weight: 800; white-space: nowrap; }
  #cb .url { top: 836px; font-size: 18px; font-weight: 600; letter-spacing: .08em; color: #9AA3B2; }
  /* Between scenes: the frame darkens (.shade), the blade cuts it up to the right, as in the logo, and
     the halves of the scene that ends part up and down over the next one */
  #cb .shade, #cb .half { inset: 0; }
  #cb .shade, #cb .half div { background: #05070B; opacity: 0; }
  #cb .half img, #cb .half div { position: absolute; inset: 0; width: 540px; height: 960px; }
  #cb .a { clip-path: polygon(-20% -60%, 120% -60%, 120% 33%, -20% 67%); }
  #cb .b { clip-path: polygon(-20% 67%, 120% 33%, 120% 160%, -20% 160%); }
  #cb .blade { left: -108px; right: auto; top: 641px; width: 860px; height: 4px; border-radius: 4px; background: #F4F8FF;
    transform-origin: 0 50%; box-shadow: 0 0 8px #5CC8FF, 0 0 26px #5CC8FF; }
  #cb.plain .shade, #cb.plain .blade { visibility: hidden; }
  #cb .mark { top: 285px; width: 230px; margin: 0 auto; }
  #cb .lockup { top: 350px; width: 390px; margin: 0 auto; }
  #cb .big { top: 560px; font-size: 38px; font-weight: 800; line-height: 1.3; }
  #cb .sub, #cb .cta { z-index: 1; } /* over the darkening, to be bright at once */
  #cb .sub { top: 462px; font: 600 24px/1.4 Manrope; }
  #cb .cta { top: 570px; font-size: 36px; font-weight: 700; color: #5CC8FF; }`;

/** In the page: the overlay of one scene and its state at t seconds */
function setupScene({ scene, previous, RINGS, LOCKUP, MARK }) {
  const board = document.querySelector('[data-boardid="showcase"]');
  if (scene.ply) board.closest(".rounded-xl").id = "cb-card";
  const root = document.createElement("div");
  root.id = "cb";
  const body = {
    intro: `<img class="mark" src="${MARK}"><div class="big">Единственный ход<br>Блестящий ход<br>Зевок</div>`,
    outro: `<img class="lockup" src="${LOCKUP}"><div class="sub">Анимированный разбор<br>шахматных партий</div><div class="cta">checkblade.ru</div>`,
  };
  root.innerHTML =
    (body[scene.kind] ??
      `<img class="logo" src="${LOCKUP}"><div class="title" style="color:${scene.color}">${scene.title}</div><div class="url">checkblade.ru</div>`) +
    `<div class="shade"></div>` +
    (previous ? ["a", "b"].map((half) => `<div class="half ${half}"><img src="${previous}"><div></div></div>`).join("") : "") +
    `<div class="blade up"></div><div class="blade down"></div>`;
  document.body.append(root);
  const $ = (s) => root.querySelector(s);
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const out = (x) => 1 - (1 - clamp(x)) ** 3;
  const born = new WeakMap();
  window.cbFrame = async (t, nowMs) => {
    // React renders through MessageChannel, which the virtual clock doesn't hold
    for (let i = 0; i < 4; i++) {
      await new Promise((done) => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = () => done();
        port2.postMessage(0);
      });
    }
    for (const animation of document.getAnimations()) {
      if (animation.playState === "finished") continue;
      if (!born.has(animation)) {
        born.set(animation, nowMs);
        animation.pause();
      }
      const time = nowMs - born.get(animation);
      if (time >= animation.effect.getComputedTiming().endTime) animation.finish();
      else animation.currentTime = time;
    }
    const show = (selector, x, dy = 18) => {
      const el = $(selector);
      if (!el) return;
      el.style.opacity = out(x);
      el.style.transform = `translateY(${(1 - out(x)) * dy}px)`;
    };
    show(".big", (t - 0.15) / 0.3);
    show(".sub", (t - RINGS[0]) / 0.15, 10);
    show(".cta", (t - RINGS[1]) / 0.15, 10);
    // The end: the frame darkens, the stroke is drawn while it does and stays (the last scene just holds)
    const ANGLE = (-Math.atan2(0.34 * 960, 1.4 * 540) * 180) / Math.PI;
    const DIM = 0.68;
    const left = scene.kind === "outro" ? Infinity : scene.length - t;
    // The start: the halves of the previous scene's last frame leave, slowly at first
    const x = previous ? clamp((t - 0.03) / 0.6) : 1;
    const shift = (x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2) * 700;
    const ending = out((0.34 - left) / 0.16);
    const draw = clamp((0.22 - left) / 0.14);
    $(".shade").style.opacity = DIM * (left < 0.34 ? ending : 1 - out((x - 0.3) / 0.7));
    for (const [half, blade, dir] of [[".a", ".up", -1], [".b", ".down", 1]]) {
      const el = $(half);
      if (el) {
        el.style.transform = `translateY(${dir * shift}px)`;
        el.style.visibility = x < 1 ? "visible" : "hidden";
        el.lastChild.style.opacity = DIM;
      }
      // The seam glows on both edges as they part
      const seam = $(blade);
      seam.style.opacity = draw > 0 ? 1 : previous ? 1 - clamp((x - 0.35) / 0.4) : 0;
      seam.style.transform = `translateY(${draw > 0 ? 0 : dir * shift}px) rotate(${ANGLE}deg) scaleX(${draw > 0 ? draw : 1})`;
    }
  };
}

/** `previous`: the last frame of the scene before. Returns its own, without the darkening and the stroke */
async function renderScene(browser, scene, previous, sink) {
  const page = await browser.newPage({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2 });
  await page.clock.install();
  await page.goto(`http://127.0.0.1:${PORT}/?lang=ru`);
  await page.waitForSelector('[data-boardid="showcase"] [data-piece]', { state: "attached" });
  await page.addStyleTag({ content: CSS });
  await page.evaluate(setupScene, { scene, previous, RINGS, LOCKUP, MARK });
  await page.waitForTimeout(300);
  const press = (label) => page.getByRole("button", { name: label, includeHidden: true, exact: true }).dispatchEvent("click");
  if (scene.ply) {
    await press("Сначала");
    await press("Пауза");
    for (let i = 1; i < scene.ply; i++) {
      await press("Следующий ход");
      await page.waitForTimeout(20);
    }
    // Let the last of these moves settle
    await page.waitForTimeout(2500);
  }
  await page.evaluate(() => document.fonts.ready.then(() => Promise.all([...document.querySelectorAll("#cb img")].map((i) => i.decode()))));
  await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 2000));

  const frames = Math.round(scene.length * FPS);
  const moveFrame = scene.ply ? Math.round(scene.at * FPS) : -1;
  let now = 0;
  for (let f = 0; f < frames; f++) {
    const next = Math.round((f * 1000) / FPS);
    if (next > now) await page.clock.runFor(next - now);
    now = next;
    if (f === moveFrame) await press("Следующий ход");
    await page.evaluate(([t, n]) => window.cbFrame(t, n), [f / FPS, now]);
    const png = await page.screenshot({ type: "png", animations: "allow", caret: "initial" });
    if (scene.kind === "only" && f === moveFrame + Math.round(0.9 * FPS)) writeFileSync(join(POSTS, "teaser-cover.png"), png);
    if (!sink.write(png)) await new Promise((r) => sink.once("drain", r));
  }
  await page.evaluate(() => document.getElementById("cb").classList.add("plain"));
  const last = await page.screenshot({ type: "png", animations: "allow", caret: "initial" });
  await page.close();
  console.log("scene", scene.kind, `${frames} frames`);
  return `data:image/png;base64,${last.toString("base64")}`;
}

/** [sound, seconds, volume]: the site's own times (useMoveSound, useMoveFx, packs.ts) */
function cueList() {
  const list = [];
  // The stroke that ends every scene but the last, and its halves parting
  for (const scene of SCENES.slice(1)) list.push(["slash", scene.start - 0.22, 0.6]);
  for (const { kind, ply, start, at } of SCENES) {
    if (!ply) continue;
    const t = start + at;
    list.push(["move", t + 0.12, 1], [kind, t + 0.16, 1]);
    // The mate: the end's sound comes when the cut has closed
    if (kind === "only") list.push(["slash", t + 0.27, 1], ["end", t + 1.41, 1]);
    if (kind === "brilliant") list.push(["quake", t + 0.12, 1]);
    if (kind === "blunder") list.push(["barrier", t, 1]);
  }
  list.push(["only", SCENES.at(-1).start + OUTRO_SOUND, 0.7]);
  return list;
}

async function renderSound(browser) {
  const { outputFiles } = await build({
    stdin: { contents: "import { renderCue } from './src/sound/synth'; window.renderCue = renderCue;", resolveDir: ROOT, loader: "ts" },
    bundle: true,
    write: false,
    format: "iife",
    loader: { ".wav": "dataurl" },
  });
  const page = await browser.newPage();
  await page.addScriptTag({ content: outputFiles[0].text });
  const base64 = await page.evaluate(
    async ({ list, total }) => {
      const RATE = 48000;
      const ctx = new OfflineAudioContext(2, Math.ceil(total * RATE), RATE);
      // The same as in src/sound/engine.ts
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -12;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.002;
      compressor.release.value = 0.12;
      compressor.connect(ctx.destination);
      for (const [cue, at, volume] of list) {
        const source = ctx.createBufferSource();
        source.buffer = await window.renderCue(cue);
        const gain = ctx.createGain();
        gain.gain.value = volume;
        source.connect(gain).connect(compressor);
        source.start(at);
      }
      const buffer = await ctx.startRendering();
      const data = new Float32Array(buffer.length * 2);
      for (let c = 0; c < 2; c++) buffer.getChannelData(c).forEach((v, i) => (data[i * 2 + c] = v));
      const bytes = new Uint8Array(data.buffer);
      let s = "";
      for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return btoa(s);
    },
    { list: cueList(), total }
  );
  await page.close();
  writeFileSync(join(TMP, "sound.f32"), Buffer.from(base64, "base64"));
}

const server = spawn(process.execPath, [join(ROOT, "e2e", "static-server.mjs"), DIST, String(PORT)], { stdio: "ignore" });
try {
  mkdirSync(POSTS, { recursive: true });
  await new Promise((r) => setTimeout(r, 800));
  const browser = await chromium.launch();
  await renderSound(browser);
  const encoder = spawn(
    "ffmpeg",
    [
      ..."-y -loglevel error -f image2pipe -framerate".split(" "), String(FPS),
      ..."-c:v png -i - -vf scale=out_color_matrix=bt709:out_range=tv -c:v libx264 -preset slow -crf 16 -pix_fmt yuv420p".split(" "),
      ..."-colorspace bt709 -color_primaries bt709 -color_trc bt709".split(" "),
      join(TMP, "video.mp4"),
    ],
    { stdio: ["pipe", "inherit", "inherit"] }
  );
  let previous = null;
  for (const scene of SCENES) previous = await renderScene(browser, scene, previous, encoder.stdin);
  const closed = new Promise((r) => encoder.on("close", r));
  encoder.stdin.end();
  if ((await closed) !== 0) throw new Error("ffmpeg failed");
  await browser.close();
  // The site's sounds are quiet on purpose: a constant gain brings them up, the limiter holds the peaks
  execFileSync(
    "ffmpeg",
    [
      "-y", "-loglevel", "error", "-i", join(TMP, "video.mp4"),
      ..."-f f32le -ar 48000 -ac 2 -i".split(" "), join(TMP, "sound.f32"),
      ..."-c:v copy -af volume=7dB,alimiter=limit=0.8:level=false:latency=true -c:a aac -b:a 192k -movflags +faststart".split(" "),
      join(POSTS, "teaser.mp4"),
    ],
    { stdio: "inherit" }
  );
  console.log("posts/teaser.mp4", `${total.toFixed(1)} s`);
} finally {
  server.kill();
  rmSync(TMP, { recursive: true, force: true });
}
