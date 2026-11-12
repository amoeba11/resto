import { searchWorkspace } from "@resto/domain";
import { serviceContext } from "@/server/context";
import { currentMemberId } from "@/server/session";
import { route } from "@/server/http";

/** GET /api/search?q= — dishes, regulars, stock, and suppliers by name. */
export const GET = route(async (request: Request) => {
  const q = new URL(request.url).searchParams.get("q") ?? "";
  const ctx = await serviceContext();
  return Response.json({ hits: await searchWorkspace(ctx, currentMemberId(request), q) });
});
