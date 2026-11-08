/** Loads the Grove & Grain demo data. Usage: pnpm db:seed */
import { createDb, resolvePgliteDir } from "../src/client";
import { seedDemo } from "../src/seed";

const url = process.env.DATABASE_URL || undefined;
const handle = await createDb({ url, dataDir: url ? undefined : resolvePgliteDir() });
await handle.migrate();
await seedDemo(handle.db);
await handle.close();
console.log(`Demo data loaded (${handle.driver}).`);
