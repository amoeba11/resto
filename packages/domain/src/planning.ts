/**
 * Reads for the remaining owner pages: agent limits, a sales P&L, a what-if baseline,
 * and tomorrow's prep list. Labor and operating expenses are not in the database, so the
 * P&L stops at gross profit after food cost and waste.
 */
import {
  agentActions,
  agentLimits,
  forecasts,
  items,
  outlets,
  posOrderItems,
  posOrders,
  recipeLines,
  recipes,
  stockLevels,
  supplierItems,
  supplierPriceHistory,
  wasteLogs,
} from "@resto/db";
import type { Agent } from "@resto/shared";
import { and, desc, eq, gte, isNull, lte } from "drizzle-orm";
import { audit } from "./audit";
import { addDays, isoDate } from "./dates";
import { nowOf, type ServiceContext } from "./context";
import { DomainError, notFound } from "./errors";
import { round2 } from "./text";

const AGENTS = ["ordering", "insights", "promotions", "labor"] as const;

export async function listAgentSettings(ctx: ServiceContext) {
  const limits = await ctx.db.select().from(agentLimits).where(eq(agentLimits.orgId, ctx.orgId));
  const actions = await ctx.db
    .select()
    .from(agentActions)
    .where(eq(agentActions.orgId, ctx.orgId))
    .orderBy(desc(agentActions.createdAt))
    .limit(40);
  return {
    limits: limits
      .filter((row) => row.outletId == null)
      .map((row) => ({
        agent: row.agent,
        enabled: row.enabled,
        spendCapPerOrder: row.spendCapPerOrder,
        priceRiseThresholdPct: row.priceRiseThresholdPct,
        messageCapPerWeek: row.messageCapPerWeek,
        approvedSupplierIds: row.approvedSupplierIds,
      })),
    activity: actions.map((row) => ({
      id: row.id,
      agent: row.agent,
      summary: row.summary,
      status: row.status,
      at: row.createdAt.toISOString(),
    })),
  };
}

export async function updateAgentSettings(
  ctx: ServiceContext,
  input: {
    agent: Agent;
    memberId: string;
    enabled?: boolean;
    spendCapPerOrder?: number | null;
    messageCapPerWeek?: number | null;
    priceRiseThresholdPct?: number | null;
  },
) {
  if (!AGENTS.includes(input.agent)) throw new DomainError("invalid_input", "Unknown agent");
  const [row] = await ctx.db
    .select()
    .from(agentLimits)
    .where(and(eq(agentLimits.orgId, ctx.orgId), eq(agentLimits.agent, input.agent), isNull(agentLimits.outletId)));
  if (!row) throw notFound("Agent limits", input.agent);
  const [updated] = await ctx.db
    .update(agentLimits)
    .set({
      enabled: input.enabled ?? row.enabled,
      spendCapPerOrder: input.spendCapPerOrder === undefined ? row.spendCapPerOrder : input.spendCapPerOrder,
      messageCapPerWeek: input.messageCapPerWeek === undefined ? row.messageCapPerWeek : input.messageCapPerWeek,
      priceRiseThresholdPct:
        input.priceRiseThresholdPct === undefined ? row.priceRiseThresholdPct : input.priceRiseThresholdPct,
    })
    .where(eq(agentLimits.id, row.id))
    .returning();
  await audit(ctx.db, ctx.orgId, { type: "user", memberId: input.memberId }, "agent.limits_updated", {
    type: "agent",
    id: input.agent,
  }, { enabled: updated!.enabled, spendCapPerOrder: updated!.spendCapPerOrder, messageCapPerWeek: updated!.messageCapPerWeek });
  return updated!;
}

async function windowTotals(ctx: ServiceContext, from: string, to: string, outletId?: string | null) {
  const orders = await ctx.db
    .select({ subtotal: posOrders.subtotal, covers: posOrders.covers, outletId: posOrders.outletId, date: posOrders.businessDate })
    .from(posOrders)
    .where(
      and(
        eq(posOrders.orgId, ctx.orgId),
        gte(posOrders.businessDate, from),
        lte(posOrders.businessDate, to),
        outletId && outletId !== "all" ? eq(posOrders.outletId, outletId) : undefined,
      ),
    );
  const waste = await ctx.db
    .select({ cost: wasteLogs.cost, outletId: wasteLogs.outletId })
    .from(wasteLogs)
    .where(
      and(
        eq(wasteLogs.orgId, ctx.orgId),
        gte(wasteLogs.loggedAt, new Date(`${from}T00:00:00Z`)),
        lte(wasteLogs.loggedAt, new Date(`${to}T23:59:59Z`)),
        outletId && outletId !== "all" ? eq(wasteLogs.outletId, outletId) : undefined,
      ),
    );
  const cogs = await recipeCost(ctx, from, to, outletId);
  const revenue = round2(orders.reduce((sum, row) => sum + row.subtotal, 0));
  const covers = orders.reduce((sum, row) => sum + row.covers, 0);
  const wasteCost = round2(waste.reduce((sum, row) => sum + row.cost, 0));
  return { revenue, covers, wasteCost, cogs };
}

export async function profitAndLoss(ctx: ServiceContext, outletId?: string | null) {
  const today = isoDate(nowOf(ctx));
  const start = addDays(today, -6);
  const priorEnd = addDays(start, -1);
  const priorStart = addDays(priorEnd, -6);
  const current = await windowTotals(ctx, start, today, outletId);
  const prior = await windowTotals(ctx, priorStart, priorEnd, outletId);
  const cogs = current.cogs;
  const foodCostPct = current.revenue > 0 ? round2((cogs / current.revenue) * 100) : 0;
  const gross = round2(current.revenue - cogs);
  const delta = (now: number, then: number) => (then > 0 ? round2(((now - then) / then) * 100) : 0);
  return {
    start,
    end: today,
    revenue: current.revenue,
    cogs,
    waste: current.wasteCost,
    gross,
    covers: current.covers,
    foodCostPct,
    revenueChangePct: delta(current.revenue, prior.revenue),
    wasteChangePct: delta(current.wasteCost, prior.wasteCost),
    note: "COGS is recipe cost at the supplier price on the sale date. Waste is listed separately and is not in COGS. Labor is not tracked.",
  };
}

async function recipeCost(ctx: ServiceContext, from: string, to: string, outletId?: string | null) {
  const sales = await ctx.db
    .select({
      date: posOrders.businessDate,
      menuId: posOrderItems.menuItemId,
      qty: posOrderItems.qty,
    })
    .from(posOrderItems)
    .innerJoin(posOrders, eq(posOrders.id, posOrderItems.posOrderId))
    .where(
      and(
        eq(posOrders.orgId, ctx.orgId),
        gte(posOrders.businessDate, from),
        lte(posOrders.businessDate, to),
        outletId && outletId !== "all" ? eq(posOrders.outletId, outletId) : undefined,
      ),
    );
  const recipeRows = await ctx.db
    .select({ menuId: recipes.menuItemId, itemId: recipeLines.itemId, qty: recipeLines.qty })
    .from(recipeLines)
    .innerJoin(recipes, eq(recipes.id, recipeLines.recipeId))
    .where(eq(recipeLines.orgId, ctx.orgId));
  const byMenu = new Map<string, { itemId: string; qty: number }[]>();
  for (const row of recipeRows) {
    const list = byMenu.get(row.menuId) ?? [];
    list.push({ itemId: row.itemId, qty: row.qty });
    byMenu.set(row.menuId, list);
  }
  const catalog = await ctx.db.select({ id: items.id, unitCost: items.unitCost }).from(items).where(eq(items.orgId, ctx.orgId));
  const fallback = new Map(catalog.map((row) => [row.id, row.unitCost ?? 0]));
  const history = await ctx.db
    .select({ itemId: supplierItems.itemId, price: supplierPriceHistory.unitPrice, on: supplierPriceHistory.effectiveOn })
    .from(supplierPriceHistory)
    .innerJoin(supplierItems, eq(supplierItems.id, supplierPriceHistory.supplierItemId))
    .where(eq(supplierPriceHistory.orgId, ctx.orgId));
  const priceOn = (itemId: string, date: string) => {
    const match = history
      .filter((row) => row.itemId === itemId && row.on <= date)
      .sort((a, b) => b.on.localeCompare(a.on))[0];
    return match?.price ?? fallback.get(itemId) ?? 0;
  };
  return round2(
    sales.reduce((sum, sale) => {
      const lines = byMenu.get(sale.menuId) ?? [];
      return sum + lines.reduce((lineSum, line) => lineSum + sale.qty * line.qty * priceOn(line.itemId, sale.date), 0);
    }, 0),
  );
}

export async function prepSheet(ctx: ServiceContext, outletId: string, date?: string) {
  const day = date ?? addDays(isoDate(nowOf(ctx)), 1);
  const [outlet] = await ctx.db.select().from(outlets).where(and(eq(outlets.orgId, ctx.orgId), eq(outlets.id, outletId)));
  if (!outlet) throw notFound("Outlet", outletId);
  const rows = await ctx.db
    .select({ forecast: forecasts, item: items, onHand: stockLevels.onHand })
    .from(forecasts)
    .innerJoin(items, eq(items.id, forecasts.itemId))
    .innerJoin(stockLevels, and(eq(stockLevels.itemId, forecasts.itemId), eq(stockLevels.outletId, forecasts.outletId)))
    .where(and(eq(forecasts.orgId, ctx.orgId), eq(forecasts.outletId, outletId), eq(forecasts.date, day)));
  return {
    date: day,
    outletId,
    items: rows
      .filter((row) => row.forecast.qty > 0)
      .map((row) => ({
        id: row.item.id,
        station: row.item.category,
        item: row.item.name,
        qty: row.forecast.qty,
        unit: row.item.unit,
        onHand: row.onHand,
        toPrep: round2(Math.max(0, row.forecast.qty - row.onHand)),
      }))
      .sort((a, b) => a.station.localeCompare(b.station) || b.toPrep - a.toPrep),
  };
}
