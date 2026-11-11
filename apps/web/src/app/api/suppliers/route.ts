import { listSuppliers } from "@resto/domain";
import { serviceContext } from "@/server/context";
import { route } from "@/server/http";

/** GET /api/suppliers — suppliers with their contact details and preferred channel. */
export const GET = route(async () =>
  Response.json({ suppliers: await listSuppliers(await serviceContext()) }),
);
