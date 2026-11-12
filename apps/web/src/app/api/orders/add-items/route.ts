import { addItemsToNextOrder } from "@resto/domain";
import { z } from "zod";
import { withOutlet } from "@/server/scope";
import { body, route } from "@/server/http";

const Input = z.object({
  outletId: z.string(),
  lines: z.array(z.object({ itemId: z.string(), qty: z.number().positive() })).min(1),
});

/** POST /api/orders/add-items — put shortages onto the supplier's draft. Nothing is sent. */
export const POST = route(async (request: Request) => {
  const input = await body(request, Input);
  const { ctx, outlet } = await withOutlet(request, input.outletId);
  const summaries = await addItemsToNextOrder(ctx, { ...input, outletId: outlet ?? input.outletId });
  return Response.json({ summaries });
});
