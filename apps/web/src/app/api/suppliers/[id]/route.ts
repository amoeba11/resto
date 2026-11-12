import { DomainError, supplierProfile, updateSupplierContact } from "@resto/domain";
import { SUPPLIER_CHANNELS } from "@resto/shared";
import { z } from "zod";
import { withOutlet } from "@/server/scope";
import { body, route } from "@/server/http";
import { currentMemberId } from "@/server/session";

const Patch = z.object({
  email: z.email().nullable().optional(),
  phone: z.string().min(5).nullable().optional(),
  whatsapp: z.string().min(5).nullable().optional(),
  preferredChannel: z.enum(SUPPLIER_CHANNELS).optional(),
});

/** GET /api/suppliers/:id — reliability, price trend, orders and the conversation log. */
export const GET = route(async (request: Request, ctx: RouteContext<"/api/suppliers/[id]">) => {
  const { id } = await ctx.params;
  const { ctx: service, outlet } = await withOutlet(request, null);
  const supplier = await supplierProfile(service, id);
  if (outlet && !supplier.outlets.includes(outlet)) {
    throw new DomainError("forbidden", "That supplier doesn't cover your outlet.");
  }
  return Response.json({ supplier });
});

/**
 * PATCH /api/suppliers/:id — change where the agent contacts a supplier, e.g.
 * `{ "email": "orders@supplier.com", "preferredChannel": "email" }`.
 */
export const PATCH = route(async (request: Request, ctx: RouteContext<"/api/suppliers/[id]">) => {
  const { id } = await ctx.params;
  const { ctx: service, outlet } = await withOutlet(request, null);
  const profile = await supplierProfile(service, id);
  if (outlet && !profile.outlets.includes(outlet)) {
    throw new DomainError("forbidden", "That supplier doesn't cover your outlet.");
  }
  const supplier = await updateSupplierContact(service, id, await body(request, Patch), currentMemberId(request));
  return Response.json({ supplier });
});
