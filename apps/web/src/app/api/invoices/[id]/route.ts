import { DomainError, getInvoice, getOrder } from "@resto/domain";
import { withOutlet } from "@/server/scope";
import { route } from "@/server/http";

/** GET /api/invoices/:id — bill lines beside what was ordered and delivered, the match and any credit request. */
export const GET = route(async (request: Request, ctx: RouteContext<"/api/invoices/[id]">) => {
  const { id } = await ctx.params;
  const { ctx: service, outlet } = await withOutlet(request, null);
  const invoice = await getInvoice(service, id);
  if (outlet && invoice.poId) {
    const order = await getOrder(service, invoice.poId);
    if (order.outletId !== outlet) {
      throw new DomainError("forbidden", "That invoice is for another outlet.");
    }
  }
  return Response.json({ invoice });
});
