import { EVENTS, reviewAndSendNow } from "@resto/agents";
import { draftOrders } from "@resto/domain";
import { z } from "zod";
import { agentDeps, dispatch } from "@/server/agent";
import { withOutlet } from "@/server/scope";
import { body, route } from "@/server/http";

const Input = z.object({ outletId: z.string().min(1), supplierId: z.string().optional() });

/**
 * POST /api/orders/draft { outletId } — runs steps 5.1 and 5.2 now ("Run now" in the app) and
 * hands each draft to the Ordering agent, which checks limits, asks the owner where needed,
 * sends and tracks it.
 */
export const POST = route(async (request: Request) => {
  const input = await body(request, Input);
  const { ctx, outlet } = await withOutlet(request, input.outletId);
  const drafts = await draftOrders(ctx, { ...input, outletId: outlet ?? input.outletId });
  const agent = await Promise.all(
    drafts.map((d) =>
      dispatch(EVENTS.orderDrafted, { orgId: ctx.orgId, poId: d.poId }, () =>
        // Without Inngest: check limits and send in-limit orders now; owner approvals wait.
        reviewAndSendNow(agentDeps, { orgId: ctx.orgId, poId: d.poId }),
      ),
    ),
  );
  return Response.json({ drafts, agent: agent.map((a) => a.mode) }, { status: 201 });
});
