import { sendOrder } from "@resto/domain";
import { messengerFromEnv } from "@resto/integrations";
import { serviceContext } from "@/server/context";
import { route } from "@/server/http";

/**
 * POST /api/orders/:id/send — sends an approved order now if the guardrails allow it. The agent
 * does this on its own; this is for "Send now" once the undo window has passed, and for local
 * dev without Inngest. The send gate still applies, so it can't skip an approval or the window.
 */
export const POST = route(async (_request: Request, ctx: RouteContext<"/api/orders/[id]/send">) => {
  const { id } = await ctx.params;
  const result = await sendOrder(await serviceContext(), id, messengerFromEnv());
  return Response.json(result, { status: result.sent ? 200 : 409 });
});
