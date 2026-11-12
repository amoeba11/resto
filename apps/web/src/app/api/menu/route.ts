import { menuEngineering } from "@resto/domain";
import { withOutlet } from "@/server/scope";
import { route } from "@/server/http";

/** GET /api/menu?outlet= — popularity, margin, and one suggestion per dish. */
export const GET = route(async (request: Request) => {
  const requested = new URL(request.url).searchParams.get("outlet");
  const { ctx, outlet } = await withOutlet(request, requested);
  return Response.json({ dishes: await menuEngineering(ctx, outlet) });
});
