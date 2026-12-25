import path from "node:path";
import { drizzle as drizzlePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

// ---------------------------------------------------------------------------
// Database client with two backends:
//
//  • External PostgreSQL — DATABASE_URL=postgresql://… (web deploys, CI, power users)
//  • Embedded PostgreSQL (PGlite, Postgres compiled to WASM) — used when
//    DATABASE_URL is empty or starts with "pglite:". Data lives in a folder on
//    disk (GRIB_DATA_DIR, or the path after "pglite:", or ./.grib-data).
//    This is what makes the desktop app work out of the box: no PostgreSQL to
//    install, no connection string to type.
//
// Initialization is lazy (first query), so importing this module never throws
// and `next build` works without any database at all.
// ---------------------------------------------------------------------------

type Db = NodePgDatabase<typeof schema>;

export type DbMode = "external" | "embedded";

const globalForDb = globalThis as typeof globalThis & {
  __gribPool?: Pool;
  __gribDb?: Db;
  __gribDbReady?: Promise<Db>;
};

export function dbMode(): DbMode {
  const url = (process.env.DATABASE_URL ?? "").trim();
  return url && !url.startsWith("pglite:") ? "external" : "embedded";
}

export function embeddedDataDir(): string {
  const url = (process.env.DATABASE_URL ?? "").trim();
  if (url.startsWith("pglite:")) {
    const fromUrl = url.slice("pglite:".length).replace(/^\/\//, "");
    if (fromUrl) return path.resolve(fromUrl);
  }
  return path.resolve(process.env.GRIB_DATA_DIR || path.join(process.cwd(), ".grib-data"));
}

async function createEmbedded(): Promise<Db> {
  const { mkdirSync } = await import("node:fs");
  const dir = embeddedDataDir();
  mkdirSync(dir, { recursive: true });
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle: drizzlePglite } = await import("drizzle-orm/pglite");
  const client = new PGlite(dir);
  await client.waitReady;
  // Query-builder and db.execute() APIs are identical between the drivers,
  // so the rest of the app keeps a single NodePgDatabase type.
  return drizzlePglite(client, { schema }) as unknown as Db;
}

function createExternal(): Db {
  if (!globalForDb.__gribPool) {
    globalForDb.__gribPool = new Pool({ connectionString: process.env.DATABASE_URL });
  }
  return drizzlePg(globalForDb.__gribPool, { schema });
}

/** Resolves the database client (creating it on first use). */
export function getDb(): Promise<Db> {
  if (globalForDb.__gribDb) return Promise.resolve(globalForDb.__gribDb);
  if (!globalForDb.__gribDbReady) {
    globalForDb.__gribDbReady = (dbMode() === "external" ? Promise.resolve(createExternal()) : createEmbedded())
      .then((db) => {
        globalForDb.__gribDb = db;
        return db;
      })
      .catch((err) => {
        globalForDb.__gribDbReady = undefined;
        throw err;
      });
  }
  return globalForDb.__gribDbReady;
}

// ---------------------------------------------------------------------------
// `db` keeps the familiar synchronous Drizzle API (db.select()…, db.query.x…,
// db.insert()…, db.execute()). Builders are thenables, so we wrap the chain:
// every call is recorded and replayed on the real client when awaited.
// ---------------------------------------------------------------------------

type Step = { prop: PropertyKey; args?: unknown[] };

function replay(steps: Step[]): Promise<unknown> {
  return getDb().then((real) => {
    let target: unknown = real;
    let parent: unknown = undefined;
    for (const step of steps) {
      const host = target as Record<PropertyKey, unknown>;
      if (step.args) {
        target = (target as (...a: unknown[]) => unknown).apply(parent, step.args);
        parent = undefined;
      } else {
        parent = host;
        target = host[step.prop];
      }
    }
    return target;
  });
}

function chain(steps: Step[]): unknown {
  const fn = function () {} as unknown as object;
  return new Proxy(fn, {
    get(_t, prop) {
      if (prop === "then") {
        return (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
          replay(steps).then(resolve, reject);
      }
      if (prop === "catch") {
        return (reject: (e: unknown) => unknown) => replay(steps).catch(reject);
      }
      if (prop === "finally") {
        return (cb: () => void) => replay(steps).finally(cb);
      }
      return chain([...steps, { prop }]);
    },
    apply(_t, _this, args) {
      return chain([...steps, { prop: "()", args }]);
    },
  });
}

// Fast path once initialized: hand out the real client directly.
export const db: Db = new Proxy({} as Db, {
  get(_t, prop) {
    const real = globalForDb.__gribDb as unknown as Record<PropertyKey, unknown> | undefined;
    if (real) {
      const value = real[prop];
      return typeof value === "function" ? (value as (...a: unknown[]) => unknown).bind(real) : value;
    }
    return chain([{ prop }]);
  },
});
