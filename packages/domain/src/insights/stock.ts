/** Reads and writes the stock screens use: inventory, counts and waste. */
import { items, outlets, stockCounts, stockLevels, wasteLogs } from "@resto/db";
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
  return rows.map((row) => ({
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
    history: counts
      .filter((count) => count.outletId === row.level.outletId && count.itemId === row.item.id)
      .slice(0, 5)
      .map((count) => count.qty)
      .reverse(),
  }));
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
