/** Ports of the servers the E2E tests start: not 3000 (npm run dev) or 8080 (the dev admin server) */
export const SITE_PORT = 4319;
export const ADMIN_PORT = 8091;
export const SITE = `http://127.0.0.1:${SITE_PORT}`;
export const ADMIN = `http://127.0.0.1:${ADMIN_PORT}`;

/** Admin login of the E2E admin server only; not a real password anywhere */
export const ADMIN_USER = 'e2e';
export const ADMIN_PASSWORD = 'e2e-only-password-not-secret';
export const ADMIN_PASSWORD_HASH = '$argon2id$v=19$m=19456,t=2,p=1$FEY/yptAWDmWtn/FR2L39Q$bYy75PMZ0cEltQKAdNX35ek+uMQ2IjLqKkhVfnf7X6U';

/** Légal's mate: 13 plies, a mate at the end, enough moves per side for accuracy */
export const LEGAL_MATE_PGN = `[Event "E2E"]
[White "White Player"]
[Black "Black Player"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5# 1-0`;
