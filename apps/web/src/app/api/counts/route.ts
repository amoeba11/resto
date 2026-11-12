import { recordCounts } from "@resto/domain";
import { z } from "zod";
import { withOutlet } from "@/server/scope";
import { currentMemberId } from "@/server/session";
import { body, route } from "@/server/http";

const Input = z.object({
  outletId: z.string(),
  counts: z.array(z.object({ itemId: z.string(), qty: z.number().nonnegative() })).min(1),
});

/** POST /api/counts — save a manual or typed count and set on-hand. */
export const POST = route(async (request: Request) => {
  const input = await body(request, Input);
  const { ctx, outlet } = await withOutlet(request, input.outletId);
  const written = await recordCounts(ctx, {
    ...input,
    outletId: outlet ?? input.outletId,
    memberId: currentMemberId(request),
  });
  return Response.json({ written }, { status: 201 });
});
