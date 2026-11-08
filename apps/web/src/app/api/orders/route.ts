import { listOrders } from "@resto/domain";
import { ORDER_STATUSES, type OrderStatus } from "@resto/shared";
import { serviceContext } from "@/server/context";
import { route } from "@/server/http";

/** GET /api/orders?outlet=riverside&status=sent,confirmed */
export const GET = route(async (request: Request) => {
  const params = new URL(request.url).searchParams;
  const status = params
    .get("status")
    ?.split(",")
    .filter((s): s is OrderStatus => (ORDER_STATUSES as readonly string[]).includes(s));
  const orders = await listOrders(await serviceContext(), {
    outletId: params.get("outlet") ?? undefined,
    supplierId: params.get("supplier") ?? undefined,
    status,
  });
  return Response.json({ orders });
});
