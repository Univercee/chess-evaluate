// Reviews the famous games offered for the home page with the app's own review (real Stockfish in
// Chromium) and prints each one's move classes; with --write <id>, saves that game and its classes
// to src/landing/showcaseGame.json, which the home page plays back without running an engine.
//
//   npm run build && node scripts/showcase-review.mjs            # compare the candidates
//   node scripts/showcase-review.mjs --write opera               # save one
//
// Rerun it (and commit the JSON) when the classification rules change (review CACHE_VERSION).
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

const PORT = 4330;
const SITE = `http://127.0.0.1:${PORT}`;

/** Public-domain classics with sacrifices and a mate */
const GAMES = {
  opera: {
    white: "Paul Morphy",
    black: "Duke Karl / Count Isouard",
    event: "Paris Opera",
    year: 1858,
    pgn: "1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0",
  },
  immortal: {
    white: "Adolf Anderssen",
    black: "Lionel Kieseritzky",
    event: "London",
    year: 1851,
    pgn: "1. e4 e5 2. f4 exf4 3. Bc4 Qh4+ 4. Kf1 b5 5. Bxb5 Nf6 6. Nf3 Qh6 7. d3 Nh5 8. Nh4 Qg5 9. Nf5 c6 10. g4 Nf6 11. Rg1 cxb5 12. h4 Qg6 13. h5 Qg5 14. Qf3 Ng8 15. Bxf4 Qf6 16. Nc3 Bc5 17. Nd5 Qxb2 18. Bd6 Bxg1 19. e5 Qxa1+ 20. Ke2 Na6 21. Nxg7+ Kd8 22. Qf6+ Nxf6 23. Be7# 1-0",
  },
  reti: {
    white: "Richard Réti",
    black: "Savielly Tartakower",
    event: "Vienna",
    year: 1910,
    pgn: "1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Nf6 5. Qd3 e5 6. dxe5 Qa5+ 7. Bd2 Qxe5 8. O-O-O Nxe4 9. Qd8+ Kxd8 10. Bg5+ Kc7 11. Bd8# 1-0",
  },
  legal: {
    white: "Legall de Kermeur",
    black: "Saint Brie",
    event: "Paris",
    year: 1750,
    pgn: "1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5# 1-0",
  },
  lasker: {
    white: "Edward Lasker",
    black: "George Alan Thomas",
    event: "London",
    year: 1912,
    pgn: "1. d4 e6 2. Nf3 f5 3. Nc3 Nf6 4. Bg5 Be7 5. Bxf6 Bxf6 6. e4 fxe4 7. Nxe4 b6 8. Ne5 O-O 9. Bd3 Bb7 10. Qh5 Qe7 11. Qxh7+ Kxh7 12. Nxf6+ Kh6 13. Neg4+ Kg5 14. h4+ Kf4 15. g3+ Kf3 16. Be2+ Kg2 17. Rh2+ Kg1 18. Kd2# 1-0",
  },
  evergreen: {
    white: "Adolf Anderssen",
    black: "Jean Dufresne",
    event: "Berlin",
    year: 1852,
    pgn: "1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. b4 Bxb4 5. c3 Ba5 6. d4 exd4 7. O-O d3 8. Qb3 Qf6 9. e5 Qg6 10. Re1 Nge7 11. Ba3 b5 12. Qxb5 Rb8 13. Qa4 Bb6 14. Nbd2 Bb7 15. Ne4 Qf5 16. Bxd3 Qh5 17. Nf6+ gxf6 18. exf6 Rg8 19. Rad1 Qxf3 20. Rxe7+ Nxe7 21. Qxd7+ Kxd7 22. Bf5+ Ke8 23. Bd7+ Kf8 24. Bxe7# 1-0",
  },
};

async function review(browser, id) {
  const page = await browser.newPage();
  await page.goto(`${SITE}/analysis`);
  await page.getByRole("tab", { name: "PGN" }).click();
  await page.getByLabel("Paste a PGN").fill(GAMES[id].pgn);
  await page.getByRole("button", { name: "Load", exact: true }).click();
  await page.getByRole("button", { name: "Start game review" }).click();
  await page.getByText("Accuracy", { exact: true }).waitFor({ timeout: 300_000 });
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("gameReviews") ?? "null"));
  await page.close();
  const [, result] = stored.entries.at(-1);
  return result.classes;
}

const server = spawn(process.execPath, ["e2e/static-server.mjs", "dist", String(PORT)], { stdio: "ignore" });
try {
  await new Promise((resolve) => setTimeout(resolve, 800));
  const browser = await chromium.launch();
  const write = process.argv.indexOf("--write");
  const ids = write >= 0 ? [process.argv[write + 1]] : Object.keys(GAMES);
  for (const id of ids) {
    if (!GAMES[id]) throw new Error(`Unknown game "${id}": ${Object.keys(GAMES).join(", ")}`);
    const classes = await review(browser, id);
    const counts = {};
    for (const c of classes) counts[c] = (counts[c] ?? 0) + 1;
    console.log(`${id}: ${JSON.stringify(counts)}`);
    console.log(`  ${classes.map((c, i) => `${i + 1}:${c}`).join(" ")}`);
    if (write >= 0) {
      const { pgn, ...info } = GAMES[id];
      writeFileSync("src/landing/showcaseGame.json", JSON.stringify({ id, ...info, pgn, classes }, null, 2) + "\n");
      console.log("Saved src/landing/showcaseGame.json");
    }
  }
  await browser.close();
} finally {
  server.kill();
}
