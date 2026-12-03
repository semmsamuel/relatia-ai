/**
 * Programmatic PostgreSQL migration runner for Relatia AI.
 * Usage: npm run db:migrate (requires DATABASE_URL)
 */
import path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

async function runMigrations(): Promise<void> {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    console.error('[db:migrate] Error: DATABASE_URL environment variable is not set.');
    process.exit(1);
  }

  const migrationsFolder = path.resolve(process.cwd(), 'drizzle');
  const pool = new Pool({ connectionString });

  try {
    const db = drizzle(pool);
    console.log(`[db:migrate] Applying migrations from ${migrationsFolder}...`);
    await migrate(db, { migrationsFolder });
    console.log('[db:migrate] PostgreSQL migrations applied successfully.');
  } finally {
    await pool.end();
  }
}

runMigrations().catch((err: unknown) => {
  console.error('[db:migrate] Migration failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
