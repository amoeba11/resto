import { prepSheet } from "@resto/domain";
import { withOutlet } from "@/server/scope";
import { route } from "@/server/http";

/** GET /api/planning/prep?outlet=&date= — forecast quantity and how much is still to prep. */
export const GET = route(async (request: Request) => {
  const params = new URL(request.url).searchParams;
  const { ctx, outlet } = await withOutlet(request, params.get("outlet") || "deli");
  const date = params.get("date") || undefined;
  return Response.json({ prep: await prepSheet(ctx, outlet ?? "deli", date) });
});
