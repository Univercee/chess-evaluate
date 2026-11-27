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

Build settings go in `.env`; copy `.env.example`. The only key is `SITE_URL`, the public address of the site. With it, the build adds canonical and hreflang tags and absolute social-preview image URLs, and emits `sitemap.xml`. Without it, the build still works.

## Deployment

- **GitHub Pages:** `.github/workflows/deploy-pages.yml` builds and publishes on every push to `master`. Its environment variables must provide every key of `.env.example`.
- **Docker:** `docker-compose up -d` builds the app and serves it with nginx on http://localhost:8080. `SITE_URL` is read from `.env`; the health check is at `/health`.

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
└── i18n.ts           # translations (en, ru, zh)
public/stockfish/     # engine builds
```

`CLAUDE.md` describes the architecture and the non-obvious decisions in detail.

## License

Apache License 2.0, see `LICENSE`.

Third-party parts:
- **Stockfish** (GPL v3): engine builds in `public/stockfish/`, run as a separate Web Worker.
- **lichess-org/chess-openings** (CC0): opening tables in `src/openings/data/`.
- **chess.js** (BSD-2-Clause), **react-chessboard** (MIT), **recharts** (MIT), **lucide-react** (ISC).
