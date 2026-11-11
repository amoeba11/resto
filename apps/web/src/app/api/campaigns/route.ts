import { listCampaigns } from "@resto/domain";
import { serviceContext } from "@/server/context";
import { route } from "@/server/http";

/** GET /api/campaigns — drafted and sent promotions. */
export const GET = route(async () => Response.json({ campaigns: await listCampaigns(await serviceContext()) }));
