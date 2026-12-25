import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

// ---------------------------------------------------------------------------
// Lazily-initialized database client.
//
// The pool is created on FIRST USE, not at import time. Importing this module
// must never throw: during `next build` Next.js imports every page/route
// module (including ones that import the DB), and in environments without
// DATABASE_URL — release CI, a fresh contributor machine — an import-time
// throw would fail the whole build. The "DATABASE_URL is required" error now
// surfaces at the first actual query instead.
// ---------------------------------------------------------------------------

type Db = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as typeof globalThis & {
  __gribPool?: Pool;
  __gribDb?: Db;
};

function getPool(): Pool {
  if (!globalForDb.__gribPool) {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      throw new Error("DATABASE_URL is required (see .env.example)");
    }
    globalForDb.__gribPool = new Pool({ connectionString: databaseUrl });
  }
  return globalForDb.__gribPool;
}

function getDb(): Db {
  if (!globalForDb.__gribDb) {
    globalForDb.__gribDb = drizzle(getPool(), { schema });
  }
  return globalForDb.__gribDb;
}

function lazyProxy<T extends object>(factory: () => T): T {
  return new Proxy({} as T, {
    get(_target, prop) {
      const real = factory() as unknown as Record<string | symbol, unknown>;
      const value = real[prop];
      return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(real) : value;
    },
  });
}

export const pool: Pool = lazyProxy<Pool>(getPool);
export const db: Db = lazyProxy<Db>(getDb);
