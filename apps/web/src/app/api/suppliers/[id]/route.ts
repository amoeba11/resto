import { supplierProfile, updateSupplierContact } from "@resto/domain";
import { SUPPLIER_CHANNELS } from "@resto/shared";
import { z } from "zod";
import { serviceContext } from "@/server/context";
import { body, route } from "@/server/http";
import { currentMemberId } from "@/server/session";

const Patch = z.object({
  email: z.email().nullable().optional(),
  phone: z.string().min(5).nullable().optional(),
  whatsapp: z.string().min(5).nullable().optional(),
  preferredChannel: z.enum(SUPPLIER_CHANNELS).optional(),
});

/** GET /api/suppliers/:id — reliability, price trend, orders and the conversation log. */
export const GET = route(async (_request: Request, ctx: RouteContext<"/api/suppliers/[id]">) => {
  const { id } = await ctx.params;
  return Response.json({ supplier: await supplierProfile(await serviceContext(), id) });
});

/**
 * PATCH /api/suppliers/:id — change where the agent contacts a supplier, e.g.
 * `{ "email": "orders@supplier.com", "preferredChannel": "email" }`.
 */
export const PATCH = route(async (request: Request, ctx: RouteContext<"/api/suppliers/[id]">) => {
  const { id } = await ctx.params;
  const supplier = await updateSupplierContact(
    await serviceContext(),
    id,
    await body(request, Patch),
    currentMemberId(request),
  );
  return Response.json({ supplier });
});
