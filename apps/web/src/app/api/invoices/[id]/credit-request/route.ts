import { sendCreditRequest } from "@resto/domain";
import { messengerFromEnv } from "@resto/integrations";
import { serviceContext } from "@/server/context";
import { route } from "@/server/http";

/**
 * POST /api/invoices/:id/credit-request — sends an owner-approved credit request now, if the
 * undo window has passed. The agent does this itself; this is "Send now" and the no-Inngest path.
 */
export const POST = route(
  async (_request: Request, ctx: RouteContext<"/api/invoices/[id]/credit-request">) => {
    const { id } = await ctx.params;
    const result = await sendCreditRequest(await serviceContext(), id, messengerFromEnv());
    return Response.json(result, { status: result.sent ? 200 : 409 });
  },
);
