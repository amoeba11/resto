import { getInvoice } from "@resto/domain";
import { serviceContext } from "@/server/context";
import { route } from "@/server/http";

/** GET /api/invoices/:id — bill lines beside what was ordered and delivered, the match and any credit request. */
export const GET = route(async (_request: Request, ctx: RouteContext<"/api/invoices/[id]">) => {
  const { id } = await ctx.params;
  return Response.json({ invoice: await getInvoice(await serviceContext(), id) });
});
