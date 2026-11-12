import { profitAndLoss, requireOwner } from "@resto/domain";
import { serviceContext } from "@/server/context";
import { currentMemberId } from "@/server/session";
import { route } from "@/server/http";

/** GET /api/planning/pnl?outlet=&days= — a window versus the window before it. Owner only. */
export const GET = route(async (request: Request) => {
  const params = new URL(request.url).searchParams;
  const outlet = params.get("outlet");
  const days = Number(params.get("days") ?? 7);
  const ctx = await serviceContext();
  await requireOwner(ctx, currentMemberId(request));
  return Response.json({ pnl: await profitAndLoss(ctx, outlet, Number.isFinite(days) ? days : 7) });
});
