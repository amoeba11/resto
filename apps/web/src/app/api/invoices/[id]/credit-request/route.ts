import { DomainError, getInvoice, getOrder, sendCreditRequest } from "@resto/domain";
import { agentDeps } from "@/server/agent";
import { withOutlet } from "@/server/scope";
import { route } from "@/server/http";

/**
 * POST /api/invoices/:id/credit-request — sends an owner-approved credit request now, if the
 * undo window has passed. The agent does this itself; this is "Send now" and the no-Inngest path.
 */
export const POST = route(
  async (request: Request, ctx: RouteContext<"/api/invoices/[id]/credit-request">) => {
    const { id } = await ctx.params;
    const { ctx: service, outlet } = await withOutlet(request, null);
    if (outlet) {
      const invoice = await getInvoice(service, id);
      if (invoice.poId) {
        const order = await getOrder(service, invoice.poId);
        if (order.outletId !== outlet) {
          throw new DomainError("forbidden", "That invoice is for another outlet.");
        }
      }
    }
    const result = await sendCreditRequest(service, id, agentDeps.messenger(service.orgId));
    return Response.json(result, { status: result.sent ? 200 : 409 });
  },
);
