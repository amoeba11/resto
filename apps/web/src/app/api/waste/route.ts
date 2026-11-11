import { listWaste, logWaste } from "@resto/domain";
import { z } from "zod";
import { serviceContext } from "@/server/context";
import { currentMemberId } from "@/server/session";
import { body, route } from "@/server/http";

/** GET /api/waste — waste log, newest first. */
export const GET = route(async () => Response.json({ logs: await listWaste(await serviceContext()) }));

const Input = z.object({
  outletId: z.string(),
  itemId: z.string(),
  qty: z.number().positive(),
  reason: z.string(),
  note: z.string().optional(),
});

/** POST /api/waste — log a waste entry. Cost is qty × unit cost. */
export const POST = route(async (request: Request) => {
  const input = await body(request, Input);
  const ctx = await serviceContext();
  const row = await logWaste(ctx, { ...input, memberId: currentMemberId(request) });
  return Response.json({ id: row.id, cost: row.cost }, { status: 201 });
});
