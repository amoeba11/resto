import { listInsights } from "@resto/domain";
import { withOutlet } from "@/server/scope";
import { route } from "@/server/http";

/** GET /api/insights — the open feed. A manager only sees their outlet. */
export const GET = route(async (request: Request) => {
  const requested = new URL(request.url).searchParams.get("outlet");
  const { ctx, outlet } = await withOutlet(request, requested);
  return Response.json({ insights: await listInsights(ctx, outlet) });
});
