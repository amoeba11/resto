/**
 * Supplier contact details: where the agent sends orders and which channel it uses.
 */
import { items, poLines, purchaseOrders, stockLevels, supplierItems, supplierMessages, supplierPriceHistory, suppliers } from "@resto/db";
import { ORDER_STATUS_LABELS, SUPPLIER_CHANNELS, type SupplierChannel } from "@resto/shared";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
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

const FILLED_STATUSES = ["sent", "confirmed", "out_for_delivery", "delivered", "checked"] as const;

export type SupplierCard = {
  id: string;
  name: string;
  category: string;
  outlets: string[];
  reliability: number | null;
  trend: number[];
  lead: string;
  minimum: number;
  lastOrder: string | null;
  contact: string;
};

export async function supplierDirectory(ctx: ServiceContext): Promise<SupplierCard[]> {
  const { db, orgId } = ctx;
  const rows = await db.select().from(suppliers).where(eq(suppliers.orgId, orgId)).orderBy(asc(suppliers.name));
  const offers = await db.select().from(supplierItems).where(eq(supplierItems.orgId, orgId));
  const history = await db
    .select()
    .from(supplierPriceHistory)
    .where(eq(supplierPriceHistory.orgId, orgId))
    .orderBy(asc(supplierPriceHistory.effectiveOn));
  const orders = await db.select().from(purchaseOrders).where(eq(purchaseOrders.orgId, orgId));
  const lines = orders.length
    ? await db.select().from(poLines).where(inArray(poLines.poId, orders.map((order) => order.id)))
    : [];
  const stock = await db
    .select({ outletId: stockLevels.outletId, itemId: stockLevels.itemId })
    .from(stockLevels)
    .where(eq(stockLevels.orgId, orgId));

  return rows.map((supplier) => {
    const mine = offers.filter((offer) => offer.supplierId === supplier.id);
    const itemIds = new Set(mine.map((offer) => offer.itemId));
    const outlets = [
      ...new Set([
        ...orders.filter((order) => order.supplierId === supplier.id).map((order) => order.outletId),
        ...stock.filter((level) => itemIds.has(level.itemId)).map((level) => level.outletId),
      ]),
    ];
    const supplierOrders = orders.filter((order) => order.supplierId === supplier.id);
    const filled = lines.filter(
      (line) =>
        supplierOrders.some(
          (order) => order.id === line.poId && (FILLED_STATUSES as readonly string[]).includes(order.status),
        ),
    );
    const hits = filled.filter((line) => line.qtyConfirmed == null || line.qtyConfirmed + 0.001 >= line.qtyOrdered).length;
    const reliability = filled.length ? Math.round((100 * hits) / filled.length) : null;
    const series = new Map<string, number[]>();
    for (const row of history) {
      if (!mine.some((offer) => offer.id === row.supplierItemId)) continue;
      const list = series.get(row.effectiveOn) ?? [];
      list.push(row.unitPrice);
      series.set(row.effectiveOn, list);
    }
    const trend = [...series.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([, prices]) => Math.round((prices.reduce((sum, price) => sum + price, 0) / prices.length) * 100) / 100);
    if (!trend.length && mine[0]) trend.push(mine[0].unitPrice, mine[0].unitPrice);
    const last = supplierOrders.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
    return {
      id: supplier.id,
      name: supplier.name,
      category: supplier.category,
      outlets,
      reliability,
      trend,
      lead: supplier.leadTimeDays === 0 ? "Same day" : `${supplier.leadTimeDays} day${supplier.leadTimeDays === 1 ? "" : "s"}`,
      minimum: supplier.minOrderValue,
      lastOrder: last ? last.createdAt.toISOString().slice(0, 10) : null,
      contact: [supplier.contactName, supplier.phone].filter(Boolean).join(" · "),
    };
  });
}

export async function supplierProfile(ctx: ServiceContext, supplierId: string) {
  const directory = await supplierDirectory(ctx);
  const card = directory.find((row) => row.id === supplierId);
  if (!card) throw notFound("Supplier", supplierId);
  const messages = await ctx.db
    .select()
    .from(supplierMessages)
    .where(and(eq(supplierMessages.orgId, ctx.orgId), eq(supplierMessages.supplierId, supplierId)))
    .orderBy(asc(supplierMessages.createdAt));
  const orders = await ctx.db
    .select()
    .from(purchaseOrders)
    .where(and(eq(purchaseOrders.orgId, ctx.orgId), eq(purchaseOrders.supplierId, supplierId)))
    .orderBy(desc(purchaseOrders.createdAt));
  const first = card.trend[0] ?? 0;
  const last = card.trend.at(-1) ?? first;
  const change = first > 0 ? Math.round(((last - first) / first) * 1000) / 10 : 0;
  return {
    ...card,
    priceNote:
      card.trend.length < 2
        ? "No price history yet."
        : change > 0
          ? `Prices are up ${change}% across the recorded history.`
          : change < 0
            ? `Prices are down ${Math.abs(change)}% across the recorded history.`
            : "Prices are flat across the recorded history.",
    reliabilityNote:
      card.reliability == null
        ? "No completed deliveries yet, so reliability isn't scored."
        : `Reliability is ${card.reliability}% of lines filled in full.`,
    messages: messages.map((message) => ({
      id: message.id,
      direction: message.direction,
      channel: message.channel,
      body: message.body,
      at: message.createdAt.toISOString(),
    })),
    orders: orders.map((order) => ({
      id: order.id,
      outletId: order.outletId,
      status: ORDER_STATUS_LABELS[order.status],
      total: order.total,
      date: order.deliveryDate,
    })),
    backups: await supplierBackups(ctx, supplierId),
  };
}

/** Rank-2 offers for this supplier's items, and the items this supplier itself backs up. */
async function supplierBackups(ctx: ServiceContext, supplierId: string) {
  const offers = await ctx.db
    .select({
      itemId: supplierItems.itemId,
      itemName: items.name,
      supplierId: supplierItems.supplierId,
      supplierName: suppliers.name,
      price: supplierItems.unitPrice,
      rank: supplierItems.rank,
    })
    .from(supplierItems)
    .innerJoin(items, eq(items.id, supplierItems.itemId))
    .innerJoin(suppliers, eq(suppliers.id, supplierItems.supplierId))
    .where(eq(supplierItems.orgId, ctx.orgId));
  const mine = offers.filter((offer) => offer.supplierId === supplierId);
  const notes: { itemName: string; role: "primary" | "backup"; otherName: string; otherPrice: number; price: number }[] = [];
  for (const offer of mine) {
    if (offer.rank === 1) {
      const backup = offers
        .filter((row) => row.itemId === offer.itemId && row.rank > 1)
        .sort((a, b) => a.rank - b.rank)[0];
      if (backup) {
        notes.push({
          itemName: offer.itemName,
          role: "primary",
          otherName: backup.supplierName,
          otherPrice: backup.price,
          price: offer.price,
        });
      }
    } else {
      const primary = offers.find((row) => row.itemId === offer.itemId && row.rank === 1);
      if (primary) {
        notes.push({
          itemName: offer.itemName,
          role: "backup",
          otherName: primary.supplierName,
          otherPrice: primary.price,
          price: offer.price,
        });
      }
    }
  }
  return notes.sort((a, b) => a.itemName.localeCompare(b.itemName));
}
