import { profitAndLoss } from "@resto/domain";
import { withOutlet } from "@/server/scope";
import { route } from "@/server/http";

/** GET /api/planning/baseline?outlet= — last week's covers, recipe cost, and food-cost %. */
export const GET = route(async (request: Request) => {
  const requested = new URL(request.url).searchParams.get("outlet");
  const { ctx, outlet } = await withOutlet(request, requested);
  const pnl = await profitAndLoss(ctx, outlet, 7);
  return Response.json({
    baseline: { covers: pnl.covers, weeklySpend: pnl.cogs, foodCostPct: pnl.foodCostPct },
  });
});
