import { loadConfig } from './config.js';
import { backup, openDb } from './db.js';
import { purgeExpiredSessions } from './auth.js';
import { buildApp, socialConfig } from './app.js';
import { purgeOldMedia } from './social/media.js';
import { markInterrupted, publishDue } from './social/posts.js';
import { takeSnapshots } from './social/stats.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

async function main() {
  const config = loadConfig();
  const db = openDb(config.DATA_DIR);
  const app = await buildApp(config, db);

  const social = socialConfig(config);

  // Daily housekeeping: expired sessions, a database backup, old post files and the networks'
  // subscriber counts (their history in the admin panel)
  const housekeeping = () => {
    purgeExpiredSessions(db);
    backup(db, config.DATA_DIR).catch((err) => app.log.error({ err }, 'backup failed'));
    purgeOldMedia(db, config.DATA_DIR);
    void takeSnapshots(db, social, (err) => app.log.warn({ err }, 'social snapshot failed'));
  };
  housekeeping();
  setInterval(housekeeping, DAY_MS).unref();

  // Scheduled posts: every minute, the ones whose time has come
  markInterrupted(db);
  setInterval(() => {
    publishDue(db, config.DATA_DIR, social).catch((err) => app.log.error({ err }, 'social publishing failed'));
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
