import { workspace } from "@resto/domain";
import { serviceContext } from "@/server/context";
import { route } from "@/server/http";

/** GET /api/settings — outlets and team members for this organisation. */
export const GET = route(async () => Response.json(await workspace(await serviceContext())));
