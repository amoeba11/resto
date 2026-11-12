import { listAgentActions } from "@resto/domain";
import { withOutlet } from "@/server/scope";
import { route } from "@/server/http";

/** GET /api/agents/activity?agent=ordering&limit=20 — "Done for you" and the agent activity log. */
export const GET = route(async (request: Request) => {
  const params = new URL(request.url).searchParams;
  const { ctx, outlet } = await withOutlet(request, null);
  const actions = await listAgentActions(ctx, {
    agent: params.get("agent") ?? undefined,
    limit: Math.min(Number(params.get("limit") ?? 50) || 50, 200),
  });
  return Response.json({
    actions: outlet ? actions.filter((action) => !action.outletId || action.outletId === outlet) : actions,
  });
});
