/**
 * Applies migrations to DATABASE_URL (Supabase/Postgres) or, when unset, to the local
 * PGlite database in PGLITE_DIR. Usage: pnpm db:migrate
 */
import { createDb, resolvePgliteDir } from "../src/client";

const url = process.env.DATABASE_URL || undefined;
const handle = await createDb({ url, dataDir: url ? undefined : resolvePgliteDir() });
await handle.migrate();
await handle.close();
console.log(`Migrations applied (${handle.driver}).`);
