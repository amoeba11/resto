/** Reads and writes the stock screens use: inventory, counts and waste. */
import { items, outlets, stockCounts, stockLevels, supplierItems, suppliers, wasteLogs } from "@resto/db";
import { and, desc, eq } from "drizzle-orm";
import { audit } from "../audit";
import { nowOf, type ServiceContext } from "../context";
import { DomainError, notFound } from "../errors";
import { round2 } from "../text";

export async function listInventory(ctx: ServiceContext) {
  const rows = await ctx.db
    .select({ level: stockLevels, item: items, outletName: outlets.name })
    .from(stockLevels)
    .innerJoin(items, eq(items.id, stockLevels.itemId))
    .innerJoin(outlets, eq(outlets.id, stockLevels.outletId))
    .where(eq(stockLevels.orgId, ctx.orgId))
    .orderBy(outlets.name, items.name);
  const counts = await ctx.db
    .select()
    .from(stockCounts)
    .where(eq(stockCounts.orgId, ctx.orgId))
    .orderBy(desc(stockCounts.countedAt));
  const latestCount = new Map<string, { qty: number; expectedQty: number | null }>();
  for (const count of counts) {
    const key = `${count.outletId}:${count.itemId}`;
    if (!latestCount.has(key)) latestCount.set(key, { qty: count.qty, expectedQty: count.expectedQty });
  }
  const offers = await ctx.db
    .select({
      itemId: supplierItems.itemId,
      supplierId: supplierItems.supplierId,
      price: supplierItems.unitPrice,
      rank: supplierItems.rank,
      supplierName: suppliers.name,
    })
    .from(supplierItems)
    .innerJoin(suppliers, eq(suppliers.id, supplierItems.supplierId))
    .where(eq(supplierItems.orgId, ctx.orgId));
  return rows.map((row) => {
    const count = latestCount.get(`${row.level.outletId}:${row.item.id}`);
    const primary = offers.filter((offer) => offer.itemId === row.item.id && offer.rank === 1)[0];
    const backup = offers
      .filter((offer) => offer.itemId === row.item.id && offer.rank > 1)
      .sort((a, b) => a.rank - b.rank)[0];
    return {
      id: `${row.level.outletId}:${row.item.id}`,
      itemId: row.item.id,
      outletId: row.level.outletId,
      name: row.item.name,
      category: row.item.category,
      unit: row.item.unit,
      onHand: row.level.onHand,
      par: row.level.par,
      unitCost: row.item.unitCost ?? 0,
      expiresOn: row.level.expiresOn,
      lastCountedAt: row.level.lastCountedAt?.toISOString() ?? null,
      outletName: row.outletName,
      variance: count?.expectedQty == null ? null : round2(count.qty - count.expectedQty),
      supplierId: primary?.supplierId ?? null,
      backupSupplier: backup ? backup.supplierName : null,
      history: counts
        .filter((entry) => entry.outletId === row.level.outletId && entry.itemId === row.item.id)
        .slice(0, 5)
        .map((entry) => entry.qty)
        .reverse(),
    };
  });
}

export async function recordCounts(
  ctx: ServiceContext,
  input: { outletId: string; counts: { itemId: string; qty: number; expectedQty?: number | null }[]; memberId: string },
): Promise<number> {
  const now = nowOf(ctx);
  let written = 0;
  for (const count of input.counts) {
    if (!Number.isFinite(count.qty) || count.qty < 0) {
      throw new DomainError("invalid_input", "A count must be zero or more");
    }
    const [level] = await ctx.db
      .select()
      .from(stockLevels)
      .where(and(eq(stockLevels.outletId, input.outletId), eq(stockLevels.itemId, count.itemId)));
    if (!level) throw notFound("Stock", count.itemId);
    await ctx.db.insert(stockCounts).values({
      orgId: ctx.orgId,
      outletId: input.outletId,
      itemId: count.itemId,
      qty: count.qty,
      expectedQty: count.expectedQty ?? level.onHand,
      method: "manual",
      countedBy: input.memberId,
      countedAt: now,
    });
    await ctx.db
      .update(stockLevels)
      .set({ onHand: count.qty, lastCountedAt: now })
      .where(eq(stockLevels.id, level.id));
    written += 1;
  }
  await audit(ctx.db, ctx.orgId, { type: "user", memberId: input.memberId }, "stock.counted", {
    type: "outlet",
    id: input.outletId,
  }, { lines: written });
  return written;
}

export async function listWaste(ctx: ServiceContext) {
  const rows = await ctx.db
    .select({ log: wasteLogs, item: items, outletName: outlets.name })
    .from(wasteLogs)
    .innerJoin(items, eq(items.id, wasteLogs.itemId))
    .innerJoin(outlets, eq(outlets.id, wasteLogs.outletId))
    .where(eq(wasteLogs.orgId, ctx.orgId))
    .orderBy(desc(wasteLogs.loggedAt));
  return rows.map((row) => ({
    id: row.log.id,
    itemId: row.item.id,
    item: row.item.name,
    qty: row.log.qty,
    unit: row.log.unit,
    reason: row.log.reason,
    outletId: row.log.outletId,
    outletName: row.outletName,
    cost: row.log.cost,
    loggedAt: row.log.loggedAt.toISOString(),
    note: row.log.note,
  }));
}

export function summarizeWaste(
  logs: { outletName: string; reason: string; cost: number; loggedAt: string }[],
) {
  const byOutlet = new Map<string, number>();
  const byReason = new Map<string, number>();
  const byWeek = new Map<string, number>();
  for (const log of logs) {
    byOutlet.set(log.outletName, round2((byOutlet.get(log.outletName) ?? 0) + log.cost));
    byReason.set(log.reason, round2((byReason.get(log.reason) ?? 0) + log.cost));
    const week = weekStart(log.loggedAt.slice(0, 10));
    byWeek.set(week, round2((byWeek.get(week) ?? 0) + log.cost));
  }
  const sortCost = (a: { cost: number }, b: { cost: number }) => b.cost - a.cost;
  return {
    byOutlet: [...byOutlet].map(([name, cost]) => ({ name, cost })).sort(sortCost),
    byReason: [...byReason].map(([reason, cost]) => ({ reason, cost })).sort(sortCost),
    byWeek: [...byWeek]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([week, cost]) => ({ week, cost })),
  };
}

function weekStart(iso: string) {
  const date = new Date(`${iso}T12:00:00Z`);
  const day = date.getUTCDay();
  const shift = (day + 6) % 7;
  date.setUTCDate(date.getUTCDate() - shift);
  return date.toISOString().slice(0, 10);
}

const REASONS = new Set(["spoiled", "overprepped", "dropped", "returned", "expired", "other"]);

export async function logWaste(
  ctx: ServiceContext,
  input: { outletId: string; itemId: string; qty: number; reason: string; memberId: string; note?: string },
) {
  if (!REASONS.has(input.reason)) throw new DomainError("invalid_input", "Unknown waste reason");
  if (!(input.qty > 0)) throw new DomainError("invalid_input", "Waste quantity must be greater than zero");
  const [item] = await ctx.db.select().from(items).where(eq(items.id, input.itemId));
  if (!item) throw notFound("Item", input.itemId);
  const unitCost = item.unitCost ?? 0;
  const [row] = await ctx.db
    .insert(wasteLogs)
    .values({
      orgId: ctx.orgId,
      outletId: input.outletId,
      itemId: input.itemId,
      qty: input.qty,
      unit: item.unit,
      reason: input.reason as "spoiled",
      unitCost,
      cost: round2(input.qty * unitCost),
      note: input.note,
      loggedBy: input.memberId,
      loggedAt: nowOf(ctx),
    })
    .returning();
  await audit(ctx.db, ctx.orgId, { type: "user", memberId: input.memberId }, "waste.logged", {
    type: "waste_log",
    id: row!.id,
  }, { qty: input.qty, cost: row!.cost });
  return row!;
}
