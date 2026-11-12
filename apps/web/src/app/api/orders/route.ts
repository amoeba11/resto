import { listOrders } from "@resto/domain";
import { ORDER_STATUSES, type OrderStatus } from "@resto/shared";
import { withOutlet } from "@/server/scope";
import { route } from "@/server/http";

/** GET /api/orders?outlet=roadhouse&status=sent,confirmed */
export const GET = route(async (request: Request) => {
  const params = new URL(request.url).searchParams;
  const status = params
    .get("status")
    ?.split(",")
    .filter((s): s is OrderStatus => (ORDER_STATUSES as readonly string[]).includes(s));
  const { ctx, outlet } = await withOutlet(request, params.get("outlet"));
  const orders = await listOrders(ctx, {
    outletId: outlet ?? undefined,
    supplierId: params.get("supplier") ?? undefined,
    status,
  });
  return Response.json({ orders });
});
