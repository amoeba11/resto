import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import type { ExtractTablesWithRelations } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT, PgTransaction } from "drizzle-orm/pg-core";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import { migrate as migratePostgres } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import * as relations from "./relations";
import * as tables from "./schema";

export const schema = { ...tables, ...relations };
export type Schema = typeof schema;

/** Works with both drivers (embedded PGlite and Postgres/Supabase) and inside transactions. */
export type Db = PgDatabase<PgQueryResultHKT, Schema, ExtractTablesWithRelations<Schema>>;
export type Tx = PgTransaction<PgQueryResultHKT, Schema, ExtractTablesWithRelations<Schema>>;

export type DbHandle = {
  db: Db;
  driver: "pglite" | "postgres";
  migrate: () => Promise<void>;
  close: () => Promise<void>;
};

export type CreateDbOptions = {
  /** Postgres connection string (Supabase). When empty, the embedded PGlite database is used. */
  url?: string;
  /** PGlite data directory. Omit for an in-memory database (tests, scripts). */
  dataDir?: string;
};

/** Finds the generated SQL migrations whether we run from source, a script or the Next.js server. */
export function migrationsFolder(): string {
  // Built with path.resolve rather than `new URL("../drizzle", import.meta.url)` so bundlers
  // do not try to treat the folder as an asset to bundle.
  let fromSource: string | undefined;
  try {
    fromSource = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "drizzle");
  } catch {
    fromSource = undefined;
  }
  const candidates = [
    process.env.RESTO_MIGRATIONS_DIR,
    fromSource,
    path.resolve(process.cwd(), "packages/db/drizzle"),
    path.resolve(process.cwd(), "../../packages/db/drizzle"),
    path.resolve(process.cwd(), "../db/drizzle"),
  ].filter((p): p is string => Boolean(p));
  const found = candidates.find((dir) => existsSync(path.join(dir, "meta", "_journal.json")));
  if (!found) throw new Error(`Resto migrations not found. Looked in: ${candidates.join(", ")}`);
  return found;
}

export async function createDb(options: CreateDbOptions = {}): Promise<DbHandle> {
  if (options.url) {
    const client = postgres(options.url, { prepare: false, max: 5 });
    const db = drizzlePostgres({ client, schema });
    return {
      db: db as unknown as Db,
      driver: "postgres",
      migrate: () => migratePostgres(db, { migrationsFolder: migrationsFolder() }),
      close: () => client.end(),
    };
  }

  if (options.dataDir) await mkdir(options.dataDir, { recursive: true });
  const client = options.dataDir ? new PGlite(options.dataDir) : new PGlite();
  const db = drizzlePglite({ client, schema });
  return {
    db: db as unknown as Db,
    driver: "pglite",
    migrate: () => migratePglite(db, { migrationsFolder: migrationsFolder() }),
    close: () => client.close(),
  };
}

/**
 * PGLITE_DIR relative to the repo root, so the Next.js app (run from apps/web) and the
 * db scripts (run from packages/db) share one local database.
 */
export function resolvePgliteDir(dir = process.env.PGLITE_DIR || ".pglite"): string {
  if (path.isAbsolute(dir)) return dir;
  let current = process.cwd();
  for (;;) {
    if (existsSync(path.join(current, "pnpm-workspace.yaml"))) return path.join(current, dir);
    const parent = path.dirname(current);
    if (parent === current) return path.resolve(dir);
    current = parent;
  }
}

let shared: Promise<DbHandle> | undefined;

/**
 * Process-wide database from the environment: DATABASE_URL for Postgres/Supabase, otherwise
 * PGlite in PGLITE_DIR. The embedded database migrates itself on first use so local dev needs
 * no setup; for Supabase, run `pnpm db:migrate`.
 */
export function getDb(): Promise<DbHandle> {
  shared ??= (async () => {
    const url = process.env.DATABASE_URL || undefined;
    const handle = await createDb({ url, dataDir: url ? undefined : resolvePgliteDir() });
    if (handle.driver === "pglite") await handle.migrate();
    return handle;
  })();
  return shared;
}
