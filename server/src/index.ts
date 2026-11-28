import { loadConfig } from './config.js';
import { backup, openDb } from './db.js';
import { purgeExpiredSessions } from './auth.js';
import { buildApp } from './app.js';

const DAY_MS = 24 * 60 * 60 * 1000;

async function main() {
  const config = loadConfig();
  const db = openDb(config.DATA_DIR);
  const app = await buildApp(config, db);

  // Daily housekeeping: expired sessions and a database backup
  const housekeeping = () => {
    purgeExpiredSessions(db);
    backup(db, config.DATA_DIR).catch((err) => app.log.error({ err }, 'backup failed'));
  };
  housekeeping();
  setInterval(housekeeping, DAY_MS).unref();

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
