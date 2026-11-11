import { profitAndLoss } from "@resto/domain";
import { serviceContext } from "@/server/context";
import { route } from "@/server/http";

/** GET /api/planning/pnl?outlet= — last 7 days versus the 7 before. */
export const GET = route(async (request: Request) => {
  const outlet = new URL(request.url).searchParams.get("outlet");
  return Response.json({ pnl: await profitAndLoss(await serviceContext(), outlet) });
});
