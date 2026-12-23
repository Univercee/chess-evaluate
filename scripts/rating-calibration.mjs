// Compares the review's accuracy and game rating with reference values (e.g. Chess.com's game
// review) on real games, to calibrate src/review/accuracy.ts. The games are a player's Chess.com
// games of one month, matched by opponent; each is reviewed by the site itself (real Stockfish in
// Chromium), and the table shows ours next to the reference, with the features a rating formula
// could use. Keep the reference file out of the repository (other players' names).
//
//   npm run build && npx --prefix server tsx scripts/rating-calibration.mjs refs.json [--pgn games.pgn] [--out data.json]
//
// The games come from the Chess.com archive (fetched from the site's page, as the importer does), or,
// with --pgn (repeatable), from PGN files with them (Chess.com's download of a month, or the archive's
// games: the headers give the players, ratings, result and end time); then the month doesn't matter.
//
// A reference may also give the move classes it counts per side ("classes": { "w": {...}, "b": {...} },
// keyed by our class names: brilliant, only, best, excellent, good, inaccuracy, mistake, miss, blunder,
// book). Where the counts differ, the table lists our moves of that class (or,
// when we have fewer, the likeliest candidates) to look at.
//
// refs.json: { "player": "name", "month": "2026/12",
//              "games": [{ "opponent": "name", "w": [accuracy, rating], "b": [accuracy, rating] }] }
// An opponent with no game or several games that month stops the run with the candidates listed;
// add "end": "2026-12-05T18:20" (the game's end time, UTC, as listed) to pick one.
// --out saves every game's losses and features, for fitting a formula without reviewing again.
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { Chess } from "chess.js";
import { chromium } from "playwright-core";
import { sideAccuracy, summarizeSides } from "../src/review/accuracy.ts";

const PORT = 4331;
const SITE = `http://127.0.0.1:${PORT}`;

const args = process.argv.slice(2);
const option = (name) => (args.indexOf(name) >= 0 ? args[args.indexOf(name) + 1] : null);
const refsPath = args.find((a, i) => !a.startsWith("--") && !["--out", "--pgn"].includes(args[i - 1]));
const outPath = option("--out");
const pgnPaths = args.filter((_, i) => args[i - 1] === "--pgn");
if (!refsPath) throw new Error("Usage: rating-calibration.mjs refs.json [--out data.json]");
// A file saved by Windows tools may start with a byte order mark
const refs = JSON.parse(readFileSync(refsPath, "utf8").replace(/^\uFEFF/, ""));

const LOSSES = ["checkmated", "resigned", "timeout", "abandoned", "lose"];

/** Games of a PGN file, in the archive's shape (players, ratings, results, end time) */
function gamesFromPgn(text) {
  return text
    .split(/\r?\n(?=\[Event )/)
    .filter((pgn) => pgn.trim())
    .map((pgn) => {
      const header = (key) => pgn.match(new RegExp(`\\[${key} "([^"]*)"\\]`))?.[1] ?? "";
      const result = header("Result");
      const termination = header("Termination");
      const ending = /checkmate/i.test(termination) ? "checkmated" : /time/i.test(termination) ? "timeout" : /abandon/i.test(termination) ? "abandoned" : "resigned";
      const side = (won) => (result === "1/2-1/2" ? "agreed" : won ? "win" : ending);
      const end = `${header("EndDate").replaceAll(".", "-")}T${header("EndTime") || "00:00:00"}Z`;
      return {
        pgn,
        rules: "chess",
        time_control: header("TimeControl"),
        end_time: Date.parse(end) / 1000 || 0,
        white: { username: header("White"), rating: Number(header("WhiteElo")), result: side(result === "1-0") },
        black: { username: header("Black"), rating: Number(header("BlackElo")), result: side(result === "0-1") },
      };
    });
}

/** Classes whose counts are compared, and how far ours may be off before the moves are listed */
const COMPARED = { brilliant: 0, only: 0, blunder: 0, miss: 0, mistake: 0, book: 0 };

/** Per side: our class counts next to the reference's, and the moves behind each difference */
function printClasses(data) {
  const rows = data.filter((r) => r.refClasses);
  if (rows.length === 0) return;
  console.log("\nClasses (ours/reference) where they differ:");
  const totals = {};
  for (const r of rows) {
    const lines = [];
    for (const cls of Object.keys(COMPARED)) {
      const ours = r.plies.filter((p) => p.cls === cls);
      const theirs = r.refClasses[cls] ?? 0;
      totals[cls] ??= { ours: 0, theirs: 0, extra: 0, missing: 0 };
      totals[cls].ours += ours.length;
      totals[cls].theirs += theirs;
      if (ours.length === theirs) continue;
      if (ours.length > theirs) totals[cls].extra += ours.length - theirs;
      else totals[cls].missing += theirs - ours.length;
      const fmt = (p) => `${p.move} (${p.cls}, loss ${p.loss === null ? "-" : p.loss.toFixed(1)}, best ${p.best ?? "-"}, after ${p.previous ?? "-"})`;
      const listed =
        ours.length > theirs
          ? ours
          : // Candidates: the biggest losses among the other moves (for brilliant and only, the best moves)
            r.plies
              .filter((p) => p.cls !== cls && p.loss !== null)
              .filter((p) => (cls === "miss" ? ["blunder", "mistake", "miss"].includes(p.previous) : true))
              .sort((a, b) => (["brilliant", "only"].includes(cls) ? a.loss - b.loss : b.loss - a.loss))
              .slice(0, Math.max(3, theirs - ours.length));
      lines.push(`    ${cls} ${ours.length}/${theirs}: ${ours.length > theirs ? "ours" : "candidates"} ${listed.map(fmt).join("; ")}`);
    }
    if (lines.length > 0) console.log(`  ${r.game} ${r.color}\n${lines.join("\n")}`);
  }
  console.log("\nTotals (ours/reference, extra, missing):");
  for (const [cls, t] of Object.entries(totals)) console.log(`  ${cls.padEnd(10)} ${t.ours}/${t.theirs}  +${t.extra} -${t.missing}`);
}

const endTime = (game) => new Date(game.end_time * 1000).toISOString().slice(0, 16);
const lower = (name) => name.toLowerCase();

/** The referenced games among the month's, or the candidates to choose from */
function match(games) {
  const chosen = [];
  const problems = [];
  for (const ref of refs.games) {
    const found = games.filter(
      (g) =>
        g.rules === "chess" &&
        [g.white.username, g.black.username].map(lower).includes(lower(ref.opponent)) &&
        (!ref.end || endTime(g) === ref.end) &&
        (pgnPaths.length > 0 || !refs.month || endTime(g).slice(0, 7) === refs.month.replace("/", "-"))
    );
    if (found.length === 1) chosen.push({ ref, game: found[0] });
    else
      problems.push(
        `${ref.opponent}: ${found.length === 0 ? "no game" : `${found.length} games`}\n` +
          found
            .map((g) => `  end ${endTime(g)} · ${g.white.username} (${g.white.rating}) - ${g.black.username} (${g.black.rating}) · ${g.time_control} · ${g.white.result}/${g.black.result}`)
            .join("\n")
      );
  }
  return { chosen, problems };
}

async function review(browser, pgn) {
  const page = await browser.newPage();
  await page.goto(`${SITE}/analysis`);
  await page.getByRole("tab", { name: "PGN" }).click();
  await page.getByLabel("Paste a PGN").fill(pgn);
  await page.getByRole("button", { name: "Load", exact: true }).click();
  await page.getByRole("button", { name: "Start game review", disabled: false }).click();
  await page.getByText("Accuracy", { exact: true }).waitFor({ timeout: 600_000 });
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("gameReviews") ?? "null"));
  await page.close();
  return stored.entries.at(-1)[1];
}

const server = spawn(process.execPath, ["e2e/static-server.mjs", "dist", String(PORT)], { stdio: "ignore" });
try {
  await new Promise((resolve) => setTimeout(resolve, 800));
  const browser = await chromium.launch();
  let games;
  if (pgnPaths.length > 0) games = pgnPaths.flatMap((path) => gamesFromPgn(readFileSync(path, "utf8")));
  else {
    // From the site's page, as the importer does: Chess.com answers scripts outside a browser with a page
    const page = await browser.newPage();
    await page.goto(`${SITE}/analysis`);
    const url = `https://api.chess.com/pub/player/${encodeURIComponent(refs.player)}/games/${refs.month}`;
    ({ games } = await page.evaluate(async (u) => (await fetch(u)).json(), url));
    await page.close();
  }

  const { chosen, problems } = match(games);
  if (problems.length > 0) {
    console.log(`Not matched one to one (add "end" to the reference):\n${problems.join("\n")}`);
    process.exitCode = 1;
  } else {
    const data = [];
    for (const { ref, game } of chosen) {
      const result = await review(browser, game.pgn);
      const chess = new Chess();
      chess.loadPgn(game.pgn);
      const history = chess.history();
      const ratings = { w: game.white.rating, b: game.black.rating };
      const sides = summarizeSides(result.losses, 0, ratings);
      const plain = summarizeSides(result.losses, 0);
      for (const color of ["w", "b"]) {
        const player = color === "w" ? game.white : game.black;
        const opponent = color === "w" ? game.black : game.white;
        const losses = result.losses.filter((l, i) => i % 2 === (color === "w" ? 0 : 1) && l !== null);
        const classes = result.classes.filter((_, i) => i % 2 === (color === "w" ? 0 : 1));
        const count = (c) => classes.filter((x) => x === c).length;
        data.push({
          game: ref.opponent,
          color,
          ref: { accuracy: ref[color][0], rating: ref[color][1] },
          accuracy: sideAccuracy(losses),
          ratingNow: sides[color].rating,
          ratingNoAnchor: plain[color].rating,
          playerRating: player.rating,
          opponentRating: opponent.rating,
          opponentAccuracy: sideAccuracy(result.losses.filter((l, i) => i % 2 === (color === "w" ? 1 : 0) && l !== null)),
          moves: losses.length,
          result: player.result === "win" ? 1 : LOSSES.includes(player.result) ? 0 : 0.5,
          ending: player.result === "win" ? opponent.result : player.result,
          timeControl: game.time_control,
          meanLoss: losses.reduce((s, l) => s + l, 0) / losses.length,
          inaccuracies: count("inaccuracy"),
          mistakes: count("mistake") + count("miss"),
          blunders: count("blunder"),
          refClasses: ref.classes?.[color] ?? null,
          losses,
          plies: result.classes
            .map((cls, i) => ({
              move: `${Math.floor(i / 2) + 1}${i % 2 ? "..." : "."} ${history[i]}`,
              cls,
              loss: result.losses[i],
              best: result.bestMoves[i]?.san ?? null,
              previous: i > 0 ? result.classes[i - 1] : null,
            }))
            .filter((_, i) => i % 2 === (color === "w" ? 0 : 1)),
        });
      }
      console.log(`reviewed ${ref.opponent} (${chess.history().length} plies)`);
    }
    const fmt = (v, d = 0) => (v === null || v === undefined ? "-" : Number(v).toFixed(d));
    console.log("\ngame              side  acc/ref       rating now/ref  diff   player  moves  res  meanLoss  ?!/?/??  oppAcc");
    for (const r of data) {
      console.log(
        `${r.game.padEnd(17)} ${r.color}     ${fmt(r.accuracy, 1).padStart(5)}/${fmt(r.ref.accuracy, 1).padEnd(6)} ${fmt(r.ratingNow).padStart(5)}/${String(r.ref.rating).padEnd(8)} ${fmt(r.ratingNow - r.ref.rating).padStart(5)}  ${String(r.playerRating).padStart(6)}  ${String(r.moves).padStart(5)}  ${String(r.result).padStart(3)}  ${fmt(r.meanLoss, 2).padStart(8)}  ${r.inaccuracies}/${r.mistakes}/${r.blunders}    ${fmt(r.opponentAccuracy, 1)}`
      );
    }
    printClasses(data);
    const rmse = (key) => Math.sqrt(data.reduce((s, r) => s + (r[key] - r.ref.rating) ** 2, 0) / data.length);
    console.log(`\nRMSE rating: ${rmse("ratingNow").toFixed(0)} (anchored on the player's rating), ${rmse("ratingNoAnchor").toFixed(0)} (accuracy alone)`);
    if (outPath) {
      writeFileSync(outPath, JSON.stringify(data, null, 2) + "\n");
      console.log(`Saved ${outPath}`);
    }
  }
  await browser.close();
} finally {
  server.kill();
}
