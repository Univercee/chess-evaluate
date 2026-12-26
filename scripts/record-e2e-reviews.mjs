// Records the review server's answers for the games the E2E tests review (e2e/reviews.json): the server
// (chess-evaluate-backend) is a private repository, so the tests answer its requests from that file.
// Rerun it, and commit the file, when the server's rules change (its version):
//
//   (in chess-evaluate-backend) npm run dev
//   npm run build && node scripts/record-e2e-reviews.mjs        # REVIEW_API=<address> for another server
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

const PORT = 4332;
const SITE = `http://127.0.0.1:${PORT}`;
const REVIEW_API = process.env.REVIEW_API ?? "http://127.0.0.1:4100";

/** The games the E2E tests review (e2e/site.spec.ts, e2e/fixtures.ts) */
const GAMES = [
  // Legall's mate (LEGAL_MATE_PGN)
  "1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5# 1-0",
  // Morphy's Opera Game (OPERA_PGN)
  "1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0",
  // The Play screen's game sent to the analysis ("Analyze game")
  "1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d3 d6 *",
];

const server = spawn(process.execPath, ["e2e/static-server.mjs", "dist", String(PORT)], { stdio: "ignore", env: { ...process.env, REVIEW_API } });
try {
  await new Promise((resolve) => setTimeout(resolve, 800));
  const browser = await chromium.launch();
  const recorded = { version: 0, games: {} };
  for (const pgn of GAMES) {
    const page = await browser.newPage();
    const answer = page.waitForResponse((response) => response.url().endsWith("/api/review") && response.request().method() === "POST", { timeout: 300_000 });
    await page.goto(`${SITE}/analysis`);
    await page.getByRole("tab", { name: "PGN" }).click();
    await page.getByLabel("Paste a PGN").fill(pgn);
    await page.getByRole("button", { name: "Load", exact: true }).click();
    await page.getByRole("button", { name: "Start game review", disabled: false }).click();
    const response = await answer;
    if (!response.ok()) throw new Error(`The review server answered ${response.status()}: is it running at ${REVIEW_API}?`);
    const { moves, startFen } = response.request().postDataJSON();
    const review = await response.json();
    recorded.version = review.version;
    recorded.games[`${startFen ? `${startFen}|` : ""}${moves.join(" ")}`] = review;
    console.log(`${moves.length} moves: ${review.classes.join(" ")}`);
    await page.close();
  }
  await browser.close();
  writeFileSync("e2e/reviews.json", JSON.stringify(recorded) + "\n");
  console.log("Saved e2e/reviews.json");
} finally {
  server.kill();
}
