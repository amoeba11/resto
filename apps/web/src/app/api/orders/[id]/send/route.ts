import { DomainError, getOrder, sendOrder } from "@resto/domain";
import { agentDeps } from "@/server/agent";
import { withOutlet } from "@/server/scope";
import { route } from "@/server/http";

/**
 * POST /api/orders/:id/send — sends an approved order now if the guardrails allow it. The agent
 * does this on its own; this is for "Send now" once the undo window has passed, and for local
 * dev without Inngest. The send gate still applies, so it can't skip an approval or the window.
 */
export const POST = route(async (request: Request, ctx: RouteContext<"/api/orders/[id]/send">) => {
  const { id } = await ctx.params;
  const { ctx: service, outlet } = await withOutlet(request, null);
  const order = await getOrder(service, id);
  if (outlet && order.outletId !== outlet) {
    throw new DomainError("forbidden", "That order is for another outlet.");
  }
  const result = await sendOrder(service, id, agentDeps.messenger(service.orgId));
  return Response.json(result, { status: result.sent ? 200 : 409 });
});
