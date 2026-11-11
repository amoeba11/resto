import { listCustomers } from "@resto/domain";
import { serviceContext } from "@/server/context";
import { route } from "@/server/http";

/** GET /api/customers — regulars, segments and channel consent. */
export const GET = route(async () => Response.json({ customers: await listCustomers(await serviceContext()) }));
