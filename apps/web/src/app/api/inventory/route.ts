import { listInventory } from "@resto/domain";
import { serviceContext } from "@/server/context";
import { route } from "@/server/http";

/** GET /api/inventory — on hand, par, cost and recent counts for every outlet. */
export const GET = route(async () => Response.json({ items: await listInventory(await serviceContext()) }));
