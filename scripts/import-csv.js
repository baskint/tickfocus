'use strict';

// Copies sessions from logs/sessions.csv into Postgres. Rows already in the
// database are skipped, so it is safe to run any time, for example to backfill
// sessions logged while the database was unreachable.
// Usage: npm run db:import   (the app's Settings > Advanced has the same button)

const path = require('path');
const db = require('../db');

const LOG_DIR = process.env.POMODORO_LOG_DIR || path.join(__dirname, '..', 'logs');
const LOG_FILE = path.join(LOG_DIR, 'sessions.csv');

async function main() {
  if (!db.getPool()) throw new Error('DATABASE_URL is not set. Copy .env.example to .env and fill it in.');
  const { total, added } = await db.importCsv(LOG_FILE);
  console.log(`${total} row(s) in ${LOG_FILE}: ${added} added, ${total - added} already in the database.`);
}

main()
  .catch((err) => {
    console.error('Import failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => db.close());
