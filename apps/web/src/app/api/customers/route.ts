import { listCustomers } from "@resto/domain";
import { withOutlet } from "@/server/scope";
import { route } from "@/server/http";

/** GET /api/customers — regulars, segments and channel consent. A manager only sees their outlet. */
export const GET = route(async (request: Request) => {
  const { ctx, outlet } = await withOutlet(request, null);
  const customers = await listCustomers(ctx);
  return Response.json({
    customers: outlet ? customers.filter((customer) => customer.outletId === outlet) : customers,
  });
});
