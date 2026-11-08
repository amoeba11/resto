import { DEMO_ORG_ID, getDb, organisations, seedDemo } from "@resto/db";
import type { ServiceContext } from "@resto/domain";

let ready: Promise<void> | undefined;

/**
 * The service context for a request. Until Supabase Auth and multi-org sign-in land, every
 * request acts on the demo organisation. A fresh local (PGlite) database is seeded on first use
 * so `pnpm dev` works with no setup.
 */
export async function serviceContext(): Promise<ServiceContext> {
  const handle = await getDb();
  ready ??= (async () => {
    if (handle.driver !== "pglite") return;
    const existing = await handle.db.select({ id: organisations.id }).from(organisations).limit(1);
    if (!existing.length) await seedDemo(handle.db);
  })();
  await ready;
  return { db: handle.db, orgId: DEMO_ORG_ID };
}
