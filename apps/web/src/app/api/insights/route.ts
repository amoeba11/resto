import { listInsights } from "@resto/domain";
import { serviceContext } from "@/server/context";
import { route } from "@/server/http";

/** GET /api/insights — the open feed. Run the agent to fill it. */
export const GET = route(async (request: Request) => {
  const outlet = new URL(request.url).searchParams.get("outlet");
  return Response.json({ insights: await listInsights(await serviceContext(), outlet) });
});
