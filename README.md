# Chess Analyzer

Free chess analysis in the browser with Stockfish: import your games from Chess.com or Lichess, get a move-by-move review, play against the engine, and see statistics for any player.

Live: https://univercee.github.io/chess-evaluate/

Interface in English, Russian and Chinese. Everything runs in the browser: the engine is a Web Worker, and there is no backend.

## Features

### Analysis
- Import games by username from **Chess.com** or **Lichess** (browse by month, or "Import last game"), or paste a **PGN** or a **FEN**.
- Evaluation bar, best-move arrow and the top 3 engine lines for every position.
- Step through the game, or play your own variation from any position.
- Players' names, ratings, avatars (Chess.com) and clocks at each move.

### Game review
- Classifies every move: brilliant, only move, best, excellent, good, inaccuracy, mistake, miss, blunder, forced.
- Shows the engine's preferred move for errors, an evaluation graph, and accuracy plus an approximate game rating for each side.
- Finished reviews are saved in the browser.

### Play
- Against Stockfish at a chosen strength (about 400 to 2850 Elo), or against yourself.
- Optional clock (1+0 up to 30+0), take back, resign, optional engine hints.
- "Analyze game" opens the finished game on the analysis tab.

### Profile
- Collects a player's Chess.com or Lichess games for the last 1, 3, 6 or 12 months.
- Results by color and time control, rating chart, activity, openings (detected from the moves), how games end, results against weaker and stronger opponents, streaks, recent games.

## Development

Requires Node.js 20 or later.

```bash
npm install
npm run dev        # dev server on http://localhost:3000
npm run typecheck  # TypeScript check (there is no test suite)
npm run build      # production build in dist/
```

The Stockfish engine files are included in `public/stockfish/` (see its README for versions and licenses).

### Configuration

Build settings go in `.env`; copy `.env.example`.

- `SITE_URL` — the public address of the site. With it, the build adds canonical and hreflang tags and absolute social-preview image URLs, and emits `sitemap.xml`.
- `ADMIN_API_URL` (optional) — the admin server, where the build reads the SEO settings.

Without them, the build still works.

Page titles, descriptions, search-engine verification codes and the Yandex Metrica counter come from `seo.defaults.json`, or from the admin server when it is set up. Each page (`/`, `/play`, `/profile`) is built as its own HTML file with its own texts.

## Deployment

- **CI:** `.github/workflows/ci.yml` typechecks and builds the site and the admin server for every pull request and every push to another branch.
- **GitHub Pages:** `.github/workflows/deploy-pages.yml` builds and publishes on every push to `master` that touches the site, or when "Publish" is pressed in the admin panel. Its environment variables must provide every required key of `.env.example` (`ADMIN_API_URL` is optional).
- **Docker:** `docker compose up -d` builds the app and serves it with nginx on http://localhost:8080. `SITE_URL` and `ADMIN_API_URL` are read from `.env`; the health check is at `/health`.

### Admin panel

An optional server for the site owner (`server/`), on a VPS with Docker:
- edit page titles, descriptions and texts in three languages with search and social previews, verification codes, indexing and the Yandex Metrica counter, then publish (it starts the GitHub Pages build);
- view statistics from Yandex Metrica: visitors, page views, pages, sources, languages, devices, goals.

Setup:
1. Point a domain (DNS A record) at the server; open ports 80 and 443.
2. Copy `server/.env.example` to `server/.env` and fill it in:
   - `ADMIN_DOMAIN`, `ADMIN_USER`;
   - `ADMIN_PASSWORD_HASH` from `cd server && npm run hash-password`;
   - a fine-grained `GITHUB_TOKEN` with "Actions: Read and write" on this repository;
   - `YANDEX_METRIKA_TOKEN`, an OAuth token with Metrica access.
3. `docker compose --profile admin up -d --build`. Caddy gets the HTTPS certificate; the database and its daily backups live in the `admin-data` volume.
4. Set `ADMIN_API_URL=https://<ADMIN_DOMAIN>` in the `github-pages` environment variables of the repository.
5. In the admin panel: enter the Metrica counter number, save, press "Create goals" on the statistics tab, and publish.

#### On a server that already runs nginx
Caddy needs ports 80 and 443, so on a server where nginx already serves other sites, use nginx for the admin domain instead. Your other sites are not affected.
1. Copy `deploy/compose.admin.yml` to `/opt/chess-admin/compose.yml`, and put the settings next to it in `/opt/chess-admin/.env` (from `server/.env.example`, without `COOKIE_SECURE=false`). The admin server listens on `127.0.0.1:8081` only.
2. Add the site from `deploy/nginx-admin.conf` (replace the domain), run `nginx -t`, reload nginx and run `certbot --nginx -d <domain>`.

#### Automatic deployment
`.github/workflows/deploy-admin.yml` runs on every push to `master` that touches `server/` (or by hand).
1. It builds the image and pushes it to GHCR (`ghcr.io/univercee/chess-evaluate-admin`, tagged with the commit).
2. Over SSH it copies the compose file, pulls the image and restarts the container, waiting for the health check. It logs in to the registry with the job's short-lived token and logs out right after, so the server keeps no GitHub credentials.

Setup, in the repository settings → Environments → `admin`:
- secrets:
  - `SSH_HOST`, `SSH_USER` (a user in the `docker` group);
  - `SSH_KEY`, a private key made for this deployment (`ssh-keygen -t ed25519 -f deploy_key`; add the public key to that user's `~/.ssh/authorized_keys`);
  - `SSH_KNOWN_HOSTS`, the output of `ssh-keyscan -t ed25519 <host>`;
- variables, optional: `SSH_PORT` (22) and `DEPLOY_PATH` (`/opt/chess-admin`).

The `.env` in `DEPLOY_PATH` is created once by hand; the deployment never changes it, and the database stays in the `chess-admin_admin-data` volume.

Yandex Metrica loads on the site only after the visitor accepts the cookie banner.

## Project structure

```
src/
├── Root.tsx          # header, tabs and routes
├── App.tsx           # Analysis tab
├── play/             # Play tab: game logic and the bot
├── profile/          # Profile tab: collecting games and statistics
├── review/           # move classification, accuracy, review cache
├── importers/        # Chess.com and Lichess APIs, PGN clocks and metadata
├── openings/         # opening detection and its tables
├── components/       # board-side widgets and sidebar panels
├── hooks/            # Stockfish worker, board size, persisted settings
├── analytics.ts      # Yandex Metrica (after consent)
├── seo.ts            # page texts embedded by the build
└── i18n.ts           # translations (en, ru, zh)
public/stockfish/     # engine builds
seo-plugin.js         # build: per-page HTML, sitemap, robots, verification tags
seo.defaults.json     # default SEO texts and settings
server/               # admin server (API + admin panel), own package
├── src/              # Fastify API: login, SEO settings, publishing, Metrica statistics
└── admin/            # admin panel (Vite + React)
```

`CLAUDE.md` describes the architecture and the non-obvious decisions in detail.

## License

Apache License 2.0, see `LICENSE`.

Third-party parts:
- **Stockfish** (GPL v3): engine builds in `public/stockfish/`, run as a separate Web Worker.
- **lichess-org/chess-openings** (CC0): opening tables in `src/openings/data/`.
- **chess.js** (BSD-2-Clause), **react-chessboard** (MIT), **recharts** (MIT), **lucide-react** (ISC); the admin server uses **Fastify** (MIT), **better-sqlite3** (MIT), **zod** (MIT) and **@node-rs/argon2** (MIT).
