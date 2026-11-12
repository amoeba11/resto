import { actOnInsight, dismissInsight, DomainError, feedbackInsight, loadInsight } from "@resto/domain";
import { z } from "zod";
import { withOutlet } from "@/server/scope";
import { currentMemberId } from "@/server/session";
import { body, route } from "@/server/http";

const Input = z.object({ action: z.enum(["dismiss", "act", "up", "down"]) });

/** POST /api/insights/:id { action: dismiss | act } */
export const POST = route(async (request: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const input = await body(request, Input);
  const { ctx: service, outlet } = await withOutlet(request, null);
  const insight = await loadInsight(service, id);
  if (outlet && insight.outletId && insight.outletId !== outlet) {
    throw new DomainError("forbidden", "That finding is for another outlet.");
  }
  if (input.action === "dismiss") {
    await dismissInsight(service, id);
    return Response.json({ status: "dismissed" });
  }
  if (input.action === "up" || input.action === "down") {
    const result = await feedbackInsight(service, id, currentMemberId(request), input.action === "up");
    return Response.json(result);
  }
  const result = await actOnInsight(service, { insightId: id, memberId: currentMemberId(request) });
  return Response.json(result);
});
