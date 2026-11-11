import { supplierDirectory } from "@resto/domain";
import { serviceContext } from "@/server/context";
import { route } from "@/server/http";

/** GET /api/suppliers — directory with reliability, price trend, lead time and last order. */
export const GET = route(async () =>
  Response.json({ suppliers: await supplierDirectory(await serviceContext()) }),
);
