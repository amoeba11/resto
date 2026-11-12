import { listWaste, logWaste, summarizeWaste } from "@resto/domain";
import { z } from "zod";
import { withOutlet } from "@/server/scope";
import { currentMemberId } from "@/server/session";
import { body, route } from "@/server/http";

/** GET /api/waste — waste log, newest first. A manager only sees their outlet. */
export const GET = route(async (request: Request) => {
  const { ctx, outlet } = await withOutlet(request, null);
  const logs = await listWaste(ctx);
  const visible = outlet ? logs.filter((log) => log.outletId === outlet) : logs;
  return Response.json({ logs: visible, breakdown: summarizeWaste(visible) });
});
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
  const { ctx, outlet } = await withOutlet(request, input.outletId);
  const row = await logWaste(ctx, { ...input, outletId: outlet ?? input.outletId, memberId: currentMemberId(request) });
  return Response.json({ id: row.id, cost: row.cost }, { status: 201 });
});
