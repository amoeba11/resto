import { integrationModes } from "@resto/integrations";
import { route } from "@/server/http";

/** GET /api/integrations/status — which integrations are live and which run on mock adapters. */
export const GET = route(async () => Response.json({ integrations: integrationModes() }));
