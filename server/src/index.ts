import { loadConfig } from './config.js';
import { backup, openDb } from './db.js';
import { purgeExpiredSessions } from './auth.js';
import { buildApp, socialBase } from './app.js';
import { resolveSettings } from './social/settings.js';
import { purgeOldMedia } from './social/media.js';
import { refreshTokens } from './social/oauth.js';
import { markInterrupted, publishDue } from './social/posts.js';
import { takeSnapshots } from './social/stats.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

async function main() {
  const config = loadConfig();
  const db = openDb(config.DATA_DIR);
  const app = await buildApp(config, db);

  // The panel's settings (app keys, the proxy) are read anew for each run
  const base = socialBase(config);
  const social = () => resolveSettings(db, base);

  // Daily housekeeping: expired sessions, a database backup, old post files, the networks' tokens
  // due for a refresh and their follower counts (their history in the admin panel)
  const housekeeping = () => {
    purgeExpiredSessions(db);
    backup(db, config.DATA_DIR).catch((err) => app.log.error({ err }, 'backup failed'));
    purgeOldMedia(db, config.DATA_DIR);
    void refreshTokens(db, social(), (err) => app.log.warn({ err }, 'social token refresh failed')).then(() =>
      takeSnapshots(db, social(), (err) => app.log.warn({ err }, 'social snapshot failed'))
    );
  };
  housekeeping();
  setInterval(housekeeping, DAY_MS).unref();

  // Every minute: publications whose time has come, and checks of those the networks are processing
  markInterrupted(db);
  setInterval(() => {
    publishDue(db, social()).catch((err) => app.log.error({ err }, 'social publishing failed'));
  }, MINUTE_MS).unref();

  await app.listen({ port: config.PORT, host: '0.0.0.0' });

  const shutdown = async () => {
    await app.close();
    db.close();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
