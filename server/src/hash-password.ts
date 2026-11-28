import { hash } from '@node-rs/argon2';
import { createInterface } from 'node:readline/promises';

/**
 * Print the ADMIN_PASSWORD_HASH line for server/.env: npm run hash-password
 * (the password is read from the terminal, or from the first argument). The hash is in single
 * quotes: it contains "$", which docker compose would otherwise expand as variables and cut out.
 */
async function main() {
  let password = process.argv[2];
  if (!password) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    password = await rl.question('Admin password: ');
    rl.close();
  }
  if (!password || password.length < 12) {
    console.error('Use a password of at least 12 characters.');
    process.exit(1);
  }
  console.log(`ADMIN_PASSWORD_HASH='${await hash(password)}'`);
}

main();
