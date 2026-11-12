import { EVENTS } from "@resto/agents";
import { checkInDelivery, DomainError, getOrder } from "@resto/domain";
import { z } from "zod";
import { dispatch } from "@/server/agent";
import { withOutlet } from "@/server/scope";
import { body, route } from "@/server/http";
import { currentMemberId } from "@/server/session";

const Input = z.object({
  lines: z.array(z.object({ poLineId: z.string(), qtyReceived: z.number().min(0) })).optional(),
  checklist: z.object({
    countedAgainstOrder: z.boolean(),
    temperaturesOk: z.boolean(),
    damageNotes: z.string().optional(),
  }),
  notes: z.string().optional(),
});

/** POST /api/orders/:id/check-in — step 5.5, the delivery check-in. */
export const POST = route(
  async (request: Request, ctx: RouteContext<"/api/orders/[id]/check-in">) => {
    const { id } = await ctx.params;
    const input = await body(request, Input);
    const { ctx: service, outlet } = await withOutlet(request, null);
    const order = await getOrder(service, id);
    if (outlet && order.outletId !== outlet) {
      throw new DomainError("forbidden", "That order is for another outlet.");
    }
    const result = await checkInDelivery(service, {
      ...input,
      poId: id,
      memberId: currentMemberId(request),
    });
    const agent = await dispatch(EVENTS.deliveryChecked, { orgId: service.orgId, poId: id });
    return Response.json({ ...result, agent: agent.mode });
  },
);
