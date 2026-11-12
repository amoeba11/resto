import { DomainError, getOrder } from "@resto/domain";
import { withOutlet } from "@/server/scope";
import { route } from "@/server/http";

/** GET /api/orders/:id — lines with "Why this quantity?", messages, approval, delivery, invoices and audit trail. */
export const GET = route(async (request: Request, ctx: RouteContext<"/api/orders/[id]">) => {
  const { id } = await ctx.params;
  const { ctx: service, outlet } = await withOutlet(request, null);
  const order = await getOrder(service, id);
  if (outlet && order.outletId !== outlet) {
    throw new DomainError("forbidden", "That order is for another outlet.");
  }
  return Response.json({ order });
});
