import { listInventory } from "@resto/domain";
import { withOutlet } from "@/server/scope";
import { route } from "@/server/http";

/** GET /api/inventory — on hand, par, cost and recent counts. A manager only sees their outlet. */
export const GET = route(async (request: Request) => {
  const { ctx, outlet } = await withOutlet(request, null);
  const items = await listInventory(ctx);
  return Response.json({ items: outlet ? items.filter((item) => item.outletId === outlet) : items });
});
