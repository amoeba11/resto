import { getOrder } from "@resto/domain";
import { serviceContext } from "@/server/context";
import { route } from "@/server/http";

/** GET /api/orders/:id — lines with "Why this quantity?", messages, approval, delivery, invoices and audit trail. */
export const GET = route(async (_request: Request, ctx: RouteContext<"/api/orders/[id]">) => {
  const { id } = await ctx.params;
  return Response.json({ order: await getOrder(await serviceContext(), id) });
});
