// Reviews the famous games offered for the home page with the app's own review (real Stockfish in
// Chromium) and prints each one's move classes; with --write <id>, saves that game and its review (the
// classes, White's win-% per position, the best moves, the comments and Shade's reactions) to
// src/landing/showcaseGame.json, which the home page plays back without running an engine.
// The moves are classified by the review server (chess-evaluate-backend, running locally: `npm run dev`
// there, on :4100, or REVIEW_API=<its address>).
//
//   npm run build && node scripts/showcase-review.mjs            # compare the candidates
//   node scripts/showcase-review.mjs evergreen lasker            # only these
//   node scripts/showcase-review.mjs --write opera               # save one
//   node scripts/showcase-review.mjs --write evergreen --out posts/impact/game.json   # save it elsewhere
//
// Each candidate's brilliant knight moves are listed too: the impact (a knight's brilliant move) plays only
// for those.
//
// Rerun it (and commit the JSON) when the classification rules change (review CACHE_VERSION).
import { spawn } from "node:child_process";
import { Chess } from "chess.js";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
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
  steinitz: {
    white: "Wilhelm Steinitz",
    black: "Curt von Bardeleben",
    event: "Hastings",
    year: 1895,
    pgn: "1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Nc3 d5 8. exd5 Nxd5 9. O-O Be6 10. Bg5 Be7 11. Bxd5 Bxd5 12. Nxd5 Qxd5 13. Bxe7 Nxe7 14. Re1 f6 15. Qe2 Qd7 16. Rac1 c6 17. d5 cxd5 18. Nd4 Kf7 19. Ne6 Rhc8 20. Qg4 g6 21. Ng5+ Ke8 22. Rxe7+ Kf8 23. Rf7+ Kg8 24. Rg7+ Kh8 25. Rxh7+ 1-0",
  },
  fischer: {
    white: "Donald Byrne",
    black: "Bobby Fischer",
    event: "New York",
    year: 1956,
    pgn: "1. Nf3 Nf6 2. c4 g6 3. Nc3 Bg7 4. d4 O-O 5. Bf4 d5 6. Qb3 dxc4 7. Qxc4 c6 8. e4 Nbd7 9. Rd1 Nb6 10. Qc5 Bg4 11. Bg5 Na4 12. Qa3 Nxc3 13. bxc3 Nxe4 14. Bxe7 Qb6 15. Bc4 Nxc3 16. Bc5 Rfe8+ 17. Kf1 Be6 18. Bxb6 Bxc4+ 19. Kg1 Ne2+ 20. Kf1 Nxd4+ 21. Kg1 Ne2+ 22. Kf1 Nc3+ 23. Kg1 axb6 24. Qb4 Ra4 25. Qxb6 Nxd1 26. h3 Rxa2 27. Kh2 Nxf2 28. Re1 Rxe1 29. Qd8+ Bf8 30. Nxe1 Bd5 31. Nf3 Ne4 32. Qb8 b5 33. h4 h5 34. Ne5 Kg7 35. Kg1 Bc5+ 36. Kf1 Ng3+ 37. Ke1 Bb4+ 38. Kd1 Bb3+ 39. Kc1 Ne2+ 40. Kb1 Nc3+ 41. Kc1 Rc2# 0-1",
  },
  friedliver: {
    white: "Fried Liver Attack",
    black: "(opening line)",
    event: "Italian Game",
    year: 1614,
    pgn: "1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7 Kxf7 7. Qf3+ Ke6 8. Nc3 Ncb4 9. a3 Nxc2+ 10. Kd1 Nxa1 11. Nxd5 Kd6 12. d4 c6 13. Bf4 exf4 14. Nxf4 *",
  },
  siberian: {
    white: "Smith-Morra Gambit",
    black: "the Siberian Trap",
    event: "Sicilian Defence",
    pgn: "1. e4 c5 2. d4 cxd4 3. c3 dxc3 4. Nxc3 Nc6 5. Nf3 e6 6. Bc4 Qc7 7. Qe2 Nf6 8. O-O Ng4 9. h3 Nd4 10. Nxd4 Qh2# 0-1",
    outcome: { winner: "b", termination: "checkmate" },
  },
  friedtrap: {
    white: "Fried Liver Attack",
    black: "the 7...Kg8 trap",
    event: "Italian Game",
    year: 1614,
    pgn: "1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7 Kxf7 7. Qf3+ Kg8 8. Bxd5+ Qxd5 9. Qxd5+ Be6 10. Qxe6# 1-0",
  },
  rubinstein: {
    white: "Georg Rotlewi",
    black: "Akiba Rubinstein",
    event: "Lodz",
    year: 1907,
    pgn: "1. d4 d5 2. Nf3 e6 3. e3 c5 4. c4 Nc6 5. Nc3 Nf6 6. dxc5 Bxc5 7. a3 a6 8. b4 Bd6 9. Bb2 O-O 10. Qd2 Qe7 11. Bd3 dxc4 12. Bxc4 b5 13. Bd3 Rd8 14. Qe2 Bb7 15. O-O Ne5 16. Nxe5 Bxe5 17. f4 Bc7 18. e4 Rac8 19. e5 Bb6+ 20. Kh1 Ng4 21. Be4 Qh4 22. g3 Rxc3 23. gxh4 Rd2 24. Qxd2 Bxe4+ 25. Qg2 Rh3 0-1",
  },
  marshall: {
    white: "Stepan Levitsky",
    black: "Frank Marshall",
    event: "Breslau",
    year: 1912,
    pgn: "1. d4 e6 2. e4 d5 3. Nc3 c5 4. Nf3 Nc6 5. exd5 exd5 6. Be2 Nf6 7. O-O Be7 8. Bg5 O-O 9. dxc5 Be6 10. Nd4 Bxc5 11. Nxe6 fxe6 12. Bg4 Qd6 13. Bh3 Rae8 14. Qd2 Bb4 15. Bxf6 Rxf6 16. Rad1 Qc5 17. Qe2 Bxc3 18. bxc3 Qxc3 19. Rxd5 Nd4 20. Qh5 Ref8 21. Re5 Rh6 22. Qg5 Rxh3 23. Rc5 Qg3 0-1",
  },
  saavedra: {
    white: "Saavedra",
    black: "(study)",
    event: "Glasgow Weekly Citizen",
    year: 1895,
    pgn: '[SetUp "1"]\n[FEN "8/8/1KP5/3r4/8/8/8/k7 w - - 0 1"]\n\n1. c7 Rd6+ 2. Kb5 Rd5+ 3. Kb4 Rd4+ 4. Kb3 Rd3+ 5. Kc2 Rd4 6. c8=R Ra4 7. Kb3 Rh4 8. Rc1# 1-0',
  },
  saavedra6: {
    white: "Saavedra",
    black: "(study)",
    event: "Glasgow Weekly Citizen",
    year: 1895,
    pgn: '[SetUp "1"]\n[FEN "8/2P5/8/8/3r4/8/2K5/k7 w - - 0 6"]\n\n6. c8=R Ra4 7. Kb3 Rh4 8. Rc1# 1-0',
  },
  saavedraQueen: {
    white: "Saavedra",
    black: "(study: the queen trap)",
    event: "Glasgow Weekly Citizen",
    year: 1895,
    outcome: { winner: null, termination: "stalemate" },
    pgn: '[SetUp "1"]\n[FEN "8/2P5/8/8/3r4/8/2K5/k7 w - - 0 6"]\n\n6. c8=Q Rc4+ 7. Qxc4 1/2-1/2',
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
  await page.getByRole("button", { name: "Start game review", disabled: false }).click();
  await page.getByText("Accuracy", { exact: true }).waitFor({ timeout: 300_000 });
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("gameReviews") ?? "null"));
  await page.close();
  const [, result] = stored.entries.at(-1);
  return result;
}

const REVIEW_API = process.env.REVIEW_API ?? "http://127.0.0.1:4100";
const server = spawn(process.execPath, ["e2e/static-server.mjs", "dist", String(PORT)], { stdio: "ignore", env: { ...process.env, REVIEW_API } });
try {
  await new Promise((resolve) => setTimeout(resolve, 800));
  const browser = await chromium.launch();
  const args = process.argv.slice(2);
  const write = args.indexOf("--write");
  const outAt = args.indexOf("--out");
  const out = outAt >= 0 ? args[outAt + 1] : "src/landing/showcaseGame.json";
  const named = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--write" && args[i - 1] !== "--out");
  const ids = write >= 0 ? [args[write + 1]] : named.length > 0 ? named : Object.keys(GAMES);
  for (const id of ids) {
    if (!GAMES[id]) throw new Error(`Unknown game "${id}": ${Object.keys(GAMES).join(", ")}`);
    const result = await review(browser, id);
    const { classes } = result;
    const counts = {};
    for (const c of classes) counts[c] = (counts[c] ?? 0) + 1;
    console.log(`${id}: ${JSON.stringify(counts)}`);
    console.log(`  ${classes.map((c, i) => `${i + 1}:${c}`).join(" ")}`);
    const chess = new Chess();
    chess.loadPgn(GAMES[id].pgn);
    const moves = chess.history({ verbose: true });
    const knights = moves
      .map((move, i) => ({ move, i }))
      .filter(({ move, i }) => move.piece === "n" && classes[i] === "brilliant")
      .map(({ move, i }) => `ply ${i + 1} (${Math.floor(i / 2) + 1}${i % 2 ? "..." : "."} ${move.san}, ${moves.length - i - 1} plies after)`);
    console.log(`  brilliant knight moves: ${knights.join(", ") || "none"}`);
    if (write >= 0) {
      const { pgn, ...info } = GAMES[id];
      mkdirSync(dirname(out), { recursive: true });
      const { whiteWin, bestMoves, comments, bestInComment, reactions } = result;
      writeFileSync(out, JSON.stringify({ id, ...info, pgn, classes, whiteWin, bestMoves, comments, bestInComment, reactions }, null, 2) + "\n");
      console.log(`Saved ${out}`);
    }
  }
  await browser.close();
} finally {
  server.kill();
}
