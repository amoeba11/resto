import { supplierDirectory } from "@resto/domain";
import { withOutlet } from "@/server/scope";
import { route } from "@/server/http";

/** GET /api/suppliers — directory. A manager only sees suppliers that cover their outlet. */
export const GET = route(async (request: Request) => {
  const { ctx, outlet } = await withOutlet(request, null);
  const suppliers = await supplierDirectory(ctx);
  return Response.json({
    suppliers: outlet ? suppliers.filter((supplier) => supplier.outlets.includes(outlet)) : suppliers,
  });
});
