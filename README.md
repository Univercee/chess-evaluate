# Checkblade

Free chess analysis in the browser with Stockfish: import your games from Chess.com or Lichess, get a move-by-move review, play against the engine, and see statistics for any player.

Interface in English, Russian and Chinese. Everything runs in the browser: the engine is a Web Worker, and there is no backend.

## Features

The home page shows what the site does and plays a famous game (Morphy's Opera Game) with the review's animations: a brilliant move shakes the board, a blunder traps it in a red barrier. The analysis screen is at `/analysis`, where move animations can be turned on or off.

### Analysis
- Import games by username from **Chess.com** or **Lichess** (browse by month, or "Import last game"), or paste a **PGN** or a **FEN**.
- Evaluation bar, best-move arrow and the top 3 engine lines for every position.
- Step through the game, or play your own variation from any position.
- Players' names, ratings, avatars (Chess.com) and clocks at each move.

### Game review
- Classifies every move: brilliant, only move, best, excellent, good, book (opening theory), inaccuracy, mistake, miss, blunder, forced.
- Shows the engine's preferred move for errors, an evaluation graph, and accuracy plus an approximate game rating for each side.
- Names the opening as each side played it.
- Finished reviews are saved in the browser.

### Play
- Against Stockfish at a chosen strength (about 400 to 2850 Elo), or against yourself.
- Optional clock (1+0 up to 30+0), take back, resign, optional engine hints.
- "Analyze game" opens the finished game on the analysis tab.

### Openings
- A board to walk through opening theory: the opening's name, its ECO code and the book moves from the position.
- Over 3,000 named openings by family, in the site's language (rare variations in English), with a search by name or ECO code; any line opens on the analysis tab.

### Profile
- Collects a player's Chess.com or Lichess games for the last 1, 3, 6 or 12 months.
- Results by color and time control, rating chart, activity, openings (detected from the moves), how games end, results against weaker and stronger opponents, streaks, recent games.

## Development

Requires Node.js 20 or later.

```bash
npm install
npm run dev        # dev server on http://localhost:3000
npm run typecheck  # TypeScript check
npm test           # unit tests (Vitest)
npm run test:e2e   # browser tests (Playwright); first run: npx playwright install chromium
npm run build      # production build in dist/
```

CI runs the tests on every pull request and before every deploy.

The Stockfish engine files are included in `public/stockfish/` (see its README for versions and licenses).

### Configuration

Build settings go in `.env`; copy `.env.example`.

- `SITE_URL` — the public address of the site. With it, the build adds canonical and hreflang tags and absolute social-preview image URLs, and emits `sitemap.xml`.
- `METRIKA_COUNTER` (optional) — the Yandex Metrica counter number, for the production build only.

Without them, the build still works.

Page titles, descriptions, search-engine verification codes and the support pages live in `seo.defaults.json`; edit them there and push to `master`. Each page (`/`, `/play`, `/openings`, `/profile`…) is built as its own HTML file with its own texts.

## Deployment

The site runs on a VPS with nginx; GitHub Actions deploys it. Social posting and statistics live in a separate tool, postdesk, with its own repository.

| Workflow | Runs on | Does |
|---|---|---|
| `ci.yml` | pull requests, by hand | typecheck, unit tests and E2E |
| `deploy-site.yml` | pushes to `master`, by hand | the tests (not for a release or by hand), then the build, uploaded over SSH; nginx serves it |

### Server setup (once)
Other sites already served by nginx on the server are not affected: each domain is its own nginx site.
1. A DNS A record for the site's domain, pointing at the server.
2. A deploy user owning the site folder: `sudo mkdir -p /var/www/chess-evaluate && sudo chown <user> /var/www/chess-evaluate`. `rsync` (`sudo apt install rsync`): deploys send only the files that changed.
3. nginx: add the site from `deploy/nginx-site.conf` (replace the domain), run `nginx -t`, reload nginx and run `certbot --nginx -d <site domain>`.

### GitHub setup (once)
Repository settings → Environments → `production`:
- secrets:
  - `SSH_HOST`, `SSH_USER`;
  - `SSH_KEY`, a private key made for deployments (`ssh-keygen -t ed25519 -f deploy_key`; add the public key to the user's `~/.ssh/authorized_keys`);
  - `SSH_KNOWN_HOSTS`, the output of `ssh-keyscan -t ed25519 <host>`;
- variables:
  - `SITE_URL` (required), e.g. `https://chess.example.com`;
  - `METRIKA_COUNTER`, the Yandex Metrica counter number (without it the site has no analytics);
  - optional: `SSH_PORT` (22), `SITE_PATH` (`/var/www/chess-evaluate`), `BASE_PATH` (`/`).

Then run "Deploy" (Actions tab). The Metrica goals the site sends are created in the counter from postdesk.

### How the site is deployed
- Each build is uploaded to its own folder, `releases/<date>-<commit>`, and the `current` link is switched to it in one step, so visitors never see a half-copied site. The newest 5 builds are kept.
- To roll back, run `ln -sfn releases/<older> current` in `/var/www/chess-evaluate`.
- After the switch the workflow checks that `<SITE_URL>/version.txt` shows the new commit.

### Other options
- **Docker:** `docker compose up -d --build` runs the site in nginx in a container, port 8080. No workflow deploys this setup.
- **Locally:** `docker compose up -d` serves the site on http://localhost:8080.

Yandex Metrica loads on the site only after the visitor accepts the cookie banner.

## Project structure

```
src/
├── Root.tsx          # header, tabs and routes
├── landing/          # home page and its showcase game
├── fx/               # move effects: packs, rules, settings
├── App.tsx           # Analysis tab (/analysis)
├── play/             # Play tab: game logic and the bot
├── profile/          # Profile tab: collecting games and statistics
├── review/           # move classification, accuracy, review cache
├── importers/        # Chess.com and Lichess APIs, PGN clocks and metadata
├── openings/         # Openings tab, opening detection and its tables
├── components/       # board-side widgets and sidebar panels
├── hooks/            # Stockfish worker, board size, persisted settings
├── analytics.ts      # Yandex Metrica (after consent)
├── seo.ts            # page texts embedded by the build
└── i18n.ts           # translations (en, ru, zh)
public/stockfish/     # engine builds
seo-plugin.js         # build: per-page HTML, sitemap, robots, verification tags
seo.defaults.json     # default SEO texts and settings
```

`CLAUDE.md` describes the architecture and the non-obvious decisions in detail.

## License

Apache License 2.0, see `LICENSE`.

Third-party parts:
- **Stockfish** (GPL v3): engine builds in `public/stockfish/`, run as a separate Web Worker.
- **lichess-org/chess-openings** (CC0): opening tables in `src/openings/data/`.
- **chess.js** (BSD-2-Clause), **react-chessboard** (MIT), **recharts** (MIT), **lucide-react** (ISC).
