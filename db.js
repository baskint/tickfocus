'use strict';

// Postgres access shared by the app and the scripts.
// The connection comes from DATABASE_URL, read from .env (gitignored) if present.
// With no DATABASE_URL, the database is simply turned off and the CSV log still works.

const fs = require('fs');
const os = require('os');
const path = require('path');

try {
  process.loadEnvFile(path.join(__dirname, '.env')); // doesn't override variables already set
} catch {
  /* no .env file: fine */
}

let pool = null;

function getPool() {
  if (!process.env.DATABASE_URL) return null;
  if (!pool) {
    const { Pool } = require('pg');
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 2,
      connectionTimeoutMillis: 5000,
    });
    pool.on('error', (err) => console.error('Postgres pool error:', err.message));
  }
  return pool;
}

const INSERT_SESSION = `
  INSERT INTO tickfocus.sessions (started_at, ended_at, phase, planned_min, actual_min, outcome, host)
  VALUES ($1, $2, $3, $4, $5, $6, $7)
  ON CONFLICT (host, started_at, phase) DO NOTHING`;

/** Insert one session. Resolves true if a row was added, false if it was already there. */
async function insertSession(s, host = os.hostname()) {
  const p = getPool();
  if (!p) return false;
  const r = await p.query(INSERT_SESSION, [
    s.start, s.end, s.phase, s.plannedMin, s.actualMin, s.outcome, host,
  ]);
  return r.rowCount === 1;
}

/** Check the connection and that the migration has been run. */
async function check() {
  const p = getPool();
  if (!p) return { configured: false, ok: false, message: 'No DATABASE_URL in .env' };
  try {
    await p.query('SELECT 1 FROM tickfocus.sessions LIMIT 0');
    return { configured: true, ok: true, message: 'Connected' };
  } catch (err) {
    const message = err.code === '42P01' || err.code === '3F000'
      ? 'Table missing: run npm run db:migrate'
      : `Can't connect: ${err.message}`;
    return { configured: true, ok: false, message };
  }
}

/**
 * Copy rows from a sessions.csv log into Postgres, skipping rows already there.
 * Returns { total, added }.
 */
async function importCsv(file) {
  if (!fs.existsSync(file)) return { total: 0, added: 0 };
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean).slice(1); // skip header
  let added = 0;
  for (const line of lines) {
    const [start, end, phase, plannedMin, actualMin, outcome] = line.split(',');
    if (await insertSession({ start, end, phase, plannedMin, actualMin, outcome })) added++;
  }
  return { total: lines.length, added };
}

async function close() {
  if (pool) {
    const p = pool;
    pool = null;
    await p.end();
  }
}

module.exports = { getPool, insertSession, check, importCsv, close };
