import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as { __pgPool?: Pool };

function getPool(): Pool {
  if (!globalForDb.__pgPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    globalForDb.__pgPool = new Pool({ connectionString: url });
  }
  return globalForDb.__pgPool;
}

let _db: ReturnType<typeof create> | undefined;
function create() {
  return drizzle(getPool(), { schema });
}

/** Lazy client so importing it does not require DATABASE_URL at build time. */
export function getDb() {
  return (_db ??= create());
}

export * from "./schema";
