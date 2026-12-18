'use strict';

// Applies migrations/*.sql in name order, each once, each in its own transaction.
// Applied migrations are recorded in public.tickfocus_migrations (its own table, so it
// never touches another app's schema_migrations in a shared database).
// Usage: yarn db:migrate

const fs = require('fs');
const path = require('path');
const db = require('../db');

const MIGRATIONS_DIR = path.join(__dirname, '..', 'migrations');

async function main() {
  const pool = db.getPool();
  if (!pool) throw new Error('DATABASE_URL is not set. Copy .env.example to .env and fill it in.');

  const client = await pool.connect();
  try {
    // Stop two runs from migrating at the same time.
    await client.query('SELECT pg_advisory_lock(hashtext($1))', ['tickfocus-migrate']);
    await client.query(`CREATE TABLE IF NOT EXISTS public.tickfocus_migrations (
      name       text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);

    const { rows } = await client.query('SELECT name FROM public.tickfocus_migrations');
    const applied = new Set(rows.map((r) => r.name));
    const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();

    let count = 0;
    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO public.tickfocus_migrations (name) VALUES ($1)', [file]);
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`${file}: ${err.message}`);
      }
      console.log(`Applied ${file}`);
      count++;
    }
    console.log(count ? `${count} migration(s) applied.` : 'Already up to date.');
  } finally {
    client.release();
    await db.close();
  }
}

main().catch((err) => {
  console.error('Migration failed:', err.message);
  process.exit(1);
});
