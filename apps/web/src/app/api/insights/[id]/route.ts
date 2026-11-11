import { actOnInsight, dismissInsight } from "@resto/domain";
import { z } from "zod";
import { serviceContext } from "@/server/context";
import { currentMemberId } from "@/server/session";
import { body, route } from "@/server/http";

const Input = z.object({ action: z.enum(["dismiss", "act"]) });

/** POST /api/insights/:id { action: dismiss | act } */
export const POST = route(async (request: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const input = await body(request, Input);
  const service = await serviceContext();
  if (input.action === "dismiss") {
    await dismissInsight(service, id);
    return Response.json({ status: "dismissed" });
  }
  const result = await actOnInsight(service, { insightId: id, memberId: currentMemberId(request) });
  return Response.json(result);
});
