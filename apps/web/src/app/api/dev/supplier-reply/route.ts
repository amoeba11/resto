import { EVENTS, supplierMessageHandler } from "@resto/agents";
import { suppliers } from "@resto/db";
import { DomainError } from "@resto/domain";
import { messengerFromEnv } from "@resto/integrations";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { agentDeps, dispatch } from "@/server/agent";
import { serviceContext } from "@/server/context";
import { body, route } from "@/server/http";

const Input = z.object({ supplierId: z.string(), body: z.string().min(1) });

/**
 * POST /api/dev/supplier-reply { supplierId, body } — pretends a supplier replied on WhatsApp.
 * Only available while messaging runs on the mock adapter (no Twilio keys), for demos and dev.
 */
export const POST = route(async (request: Request) => {
  if (messengerFromEnv().provider !== "mock")
    throw new DomainError("not_found", "Only available with mock messaging");
  const input = await body(request, Input);
  const ctx = await serviceContext();
  const [supplier] = await ctx.db
    .select()
    .from(suppliers)
    .where(and(eq(suppliers.orgId, ctx.orgId), eq(suppliers.id, input.supplierId)));
  if (!supplier) throw new DomainError("not_found", `Supplier ${input.supplierId} not found`);
  const data = {
    orgId: ctx.orgId,
    from: supplier.whatsapp ?? supplier.phone ?? "",
    body: input.body,
    channel: "whatsapp" as const,
    provider: "mock",
  };
  const agent = await dispatch(EVENTS.supplierMessage, data, (step) =>
    supplierMessageHandler(agentDeps, data, step),
  );
  return Response.json({ agent: agent.mode, result: agent.result ?? null }, { status: 202 });
});
