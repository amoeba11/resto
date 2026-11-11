/**
 * Supplier contact details: where the agent sends orders and which channel it uses.
 */
import { suppliers } from "@resto/db";
import { SUPPLIER_CHANNELS, type SupplierChannel } from "@resto/shared";
import { and, asc, eq } from "drizzle-orm";
import { audit } from "./audit";
import type { ServiceContext } from "./context";
import { DomainError, notFound } from "./errors";

export async function listSuppliers(ctx: ServiceContext) {
  return ctx.db
    .select({
      id: suppliers.id,
      name: suppliers.name,
      contactName: suppliers.contactName,
      email: suppliers.email,
      phone: suppliers.phone,
      whatsapp: suppliers.whatsapp,
      preferredChannel: suppliers.preferredChannel,
    })
    .from(suppliers)
    .where(eq(suppliers.orgId, ctx.orgId))
    .orderBy(asc(suppliers.name));
}

export async function updateSupplierContact(
  ctx: ServiceContext,
  supplierId: string,
  patch: {
    email?: string | null;
    phone?: string | null;
    whatsapp?: string | null;
    preferredChannel?: SupplierChannel;
  },
  memberId: string,
) {
  const [supplier] = await ctx.db
    .select()
    .from(suppliers)
    .where(and(eq(suppliers.orgId, ctx.orgId), eq(suppliers.id, supplierId)));
  if (!supplier) throw notFound("Supplier", supplierId);
  if (patch.preferredChannel && !SUPPLIER_CHANNELS.includes(patch.preferredChannel)) {
    throw new DomainError("invalid_input", `Unknown channel ${patch.preferredChannel}`);
  }
  const changes = {
    email: patch.email === undefined ? supplier.email : (patch.email?.trim().toLowerCase() ?? null),
    phone: patch.phone === undefined ? supplier.phone : patch.phone,
    whatsapp: patch.whatsapp === undefined ? supplier.whatsapp : patch.whatsapp,
    preferredChannel: patch.preferredChannel ?? supplier.preferredChannel,
  };
  const email = changes.preferredChannel === "email";
  if (!(email ? changes.email : (changes.whatsapp ?? changes.phone))) {
    throw new DomainError(
      "invalid_input",
      `${supplier.name} needs ${email ? "an email address" : "a phone number"} to be contacted by ${changes.preferredChannel}`,
    );
  }
  return ctx.db.transaction(async (tx) => {
    const [updated] = await tx
      .update(suppliers)
      .set(changes)
      .where(eq(suppliers.id, supplierId))
      .returning();
    await audit(
      tx,
      ctx.orgId,
      { type: "user", memberId },
      "supplier.contact_updated",
      { type: "supplier", id: supplierId },
      { patch },
    );
    return updated!;
  });
}
