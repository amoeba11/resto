/**
 * Deterministic findings for the Insights agent. Every dollar figure is computed here.
 * Claude may rewrite the sentences later; it must not change these numbers.
 */
import {
  forecasts,
  items,
  outlets,
  posOrderItems,
  posOrders,
  recipeLines,
  recipes,
  stockCounts,
  stockLevels,
  supplierItems,
  supplierPriceHistory,
  wasteLogs,
} from "@resto/db";
import type { InsightAction, InsightKind } from "@resto/shared";
import { and, eq, gte, lte } from "drizzle-orm";
import { addDays, isoDate } from "../dates";
import { nowOf, type ServiceContext } from "../context";

export type InsightDraft = {
  id: string;
  outletId: string | null;
  itemId: string | null;
  kind: InsightKind;
  typeLabel: "Sales" | "Food cost" | "Suppliers" | "Waste";
  headline: string;
  detail: string;
  impact: number;
  action: InsightAction;
  actionLabel: string;
  evidence: Record<string, unknown>;
  chart: number[];
};

const round2 = (n: number) => Math.round(n * 100) / 100;
const usd = (n: number) => `$${round2(n).toFixed(2)}`;

const LOW_STOCK_MIN = 10;
const EXPIRING_MIN = 10;
const WASTE_MIN = 20;
const VARIANCE_MIN = 15;
const PRICE_RISE_MIN = 0.05;
/** A twentieth of a point is enough to surface a supplier-driven move on a large menu. */
const FOOD_COST_DRIFT = 0.05;

function insightId(kind: string, outletId: string | null, itemId: string | null): string {
  return `ins_${kind}_${outletId ?? "all"}_${itemId ?? "none"}`;
}

export async function detectInsights(ctx: ServiceContext): Promise<InsightDraft[]> {
  const today = isoDate(nowOf(ctx));
  const horizon = addDays(today, 14);
  const wasteSince = addDays(today, -14);
  const salesSince = addDays(today, -35);
  const { db, orgId } = ctx;

  const stock = await db
    .select({
      level: stockLevels,
      item: items,
      outletName: outlets.name,
    })
    .from(stockLevels)
    .innerJoin(items, eq(items.id, stockLevels.itemId))
    .innerJoin(outlets, eq(outlets.id, stockLevels.outletId))
    .where(eq(stockLevels.orgId, orgId));

  const forecastRows = await db
    .select()
    .from(forecasts)
    .where(and(eq(forecasts.orgId, orgId), gte(forecasts.date, today), lte(forecasts.date, horizon)));

  const forecastQty = (outletId: string, itemId: string, date: string) =>
    forecastRows.find((row) => row.outletId === outletId && row.itemId === itemId && row.date === date)?.qty ?? 0;

  const costOf = (itemId: string) => stock.find((row) => row.item.id === itemId)?.item.unitCost ?? 0;

  const drafts: InsightDraft[] = [];

  const low: InsightDraft[] = [];
  for (const row of stock) {
    const next = [0, 1].map((offset) => forecastQty(row.level.outletId, row.item.id, addDays(today, offset)));
    const need = round2(next[0]! + next[1]!);
    if (need <= 0 || row.level.onHand >= need) continue;
    const short = round2(need - row.level.onHand);
    const impact = round2(short * (row.item.unitCost ?? 0));
    if (impact < LOW_STOCK_MIN) continue;
    const chart = Array.from({ length: 7 }, (_, offset) =>
      forecastQty(row.level.outletId, row.item.id, addDays(today, offset)),
    );
    low.push({
      id: insightId("low_stock", row.level.outletId, row.item.id),
      outletId: row.level.outletId,
      itemId: row.item.id,
      kind: "low_stock",
      typeLabel: "Sales",
      headline: `${row.item.name} at ${row.outletName} won't cover the next two days`,
      detail: `${row.level.onHand} ${row.item.unit} on hand, and the forecast uses ${need} ${row.item.unit}. Short ${short} ${row.item.unit}, about ${usd(impact)}.`,
      impact,
      action: "add_to_order",
      actionLabel: "Add to next order",
      evidence: {
        onHand: row.level.onHand,
        forecast: need,
        short,
        unit: row.item.unit,
        unitCost: row.item.unitCost,
      },
      chart,
    });
  }
  drafts.push(...low.sort((a, b) => b.impact - a.impact).slice(0, 4));

  for (const row of stock) {
    if (!row.level.expiresOn || row.level.expiresOn > addDays(today, 4)) continue;
    let usage = 0;
    for (let date = today; date < row.level.expiresOn; date = addDays(date, 1)) {
      usage += forecastQty(row.level.outletId, row.item.id, date);
    }
    const surplus = round2(Math.max(0, row.level.onHand - usage));
    const impact = round2(surplus * (row.item.unitCost ?? 0));
    if (impact < EXPIRING_MIN) continue;
    const other = stock.find(
      (candidate) =>
        candidate.item.id === row.item.id &&
        candidate.level.outletId !== row.level.outletId &&
        candidate.level.onHand < candidate.level.par,
    );
    const daysLeft = Math.max(
      0,
      Math.round((new Date(`${row.level.expiresOn}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86400000),
    );
    const transfer = Boolean(other);
    drafts.push({
      id: insightId("expiring", row.level.outletId, row.item.id),
      outletId: row.level.outletId,
      itemId: row.item.id,
      kind: "expiring",
      typeLabel: "Waste",
      headline: `${row.item.name} at ${row.outletName} expires in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`,
      detail: `${surplus} ${row.item.unit} won't be used before ${row.level.expiresOn}. ${usd(impact)} at risk.`,
      impact,
      action: transfer ? "transfer" : "suggest_special",
      actionLabel: transfer ? `Transfer to ${other!.outletName}` : "Suggest a special",
      evidence: {
        expiresOn: row.level.expiresOn,
        surplus,
        unit: row.item.unit,
        daysLeft,
        toOutletId: other?.level.outletId ?? null,
        qty: transfer ? Math.min(surplus, round2(other!.level.par - other!.level.onHand)) : surplus,
      },
      chart: [impact],
    });
  }

  const waste = await db
    .select({ log: wasteLogs, item: items, outletName: outlets.name })
    .from(wasteLogs)
    .innerJoin(items, eq(items.id, wasteLogs.itemId))
    .innerJoin(outlets, eq(outlets.id, wasteLogs.outletId))
    .where(and(eq(wasteLogs.orgId, orgId), gte(wasteLogs.loggedAt, new Date(`${wasteSince}T00:00:00Z`))));

  const wasteGroups = new Map<string, { cost: number; qty: number; reasons: Record<string, number>; name: string; outletName: string; unit: string; outletId: string; itemId: string; weeks: number[] }>();
  for (const row of waste) {
    const key = `${row.log.outletId}|${row.log.itemId}`;
    const group = wasteGroups.get(key) ?? {
      cost: 0,
      qty: 0,
      reasons: {},
      name: row.item.name,
      outletName: row.outletName,
      unit: row.item.unit,
      outletId: row.log.outletId,
      itemId: row.log.itemId,
      weeks: [0, 0],
    };
    group.cost += row.log.cost;
    group.qty += row.log.qty;
    group.reasons[row.log.reason] = (group.reasons[row.log.reason] ?? 0) + row.log.cost;
    const week = row.log.loggedAt >= new Date(`${addDays(today, -7)}T00:00:00Z`) ? 1 : 0;
    group.weeks[week] = (group.weeks[week] ?? 0) + row.log.cost;
    wasteGroups.set(key, group);
  }
  const byOutlet = new Map<string, (typeof wasteGroups extends Map<string, infer V> ? V : never)>();
  for (const group of wasteGroups.values()) {
    const current = byOutlet.get(group.outletId);
    if (!current || group.cost > current.cost) byOutlet.set(group.outletId, group);
  }
  for (const group of byOutlet.values()) {
    if (group.cost < WASTE_MIN) continue;
    const topReason = Object.entries(group.reasons).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "other";
    const overprep = (group.reasons.overprepped ?? 0) > group.cost * 0.4;
    drafts.push({
      id: insightId("waste", group.outletId, group.itemId),
      outletId: group.outletId,
      itemId: group.itemId,
      kind: "waste",
      typeLabel: "Waste",
      headline: `${group.name} is the biggest waste at ${group.outletName}`,
      detail: `${usd(group.cost)} thrown out in 14 days, mostly ${topReason.replace("_", " ")}.`,
      impact: round2(group.cost),
      action: overprep ? "lower_par" : "suggest_special",
      actionLabel: overprep ? "Lower par" : "Suggest a special",
      evidence: {
        cost: round2(group.cost),
        qty: round2(group.qty),
        unit: group.unit,
        reason: topReason,
        suggestedPar: null,
      },
      chart: group.weeks.map((value) => round2(value)),
    });
  }

  const counts = await db
    .select({ count: stockCounts, item: items, outletName: outlets.name })
    .from(stockCounts)
    .innerJoin(items, eq(items.id, stockCounts.itemId))
    .innerJoin(outlets, eq(outlets.id, stockCounts.outletId))
    .where(and(eq(stockCounts.orgId, orgId), gte(stockCounts.countedAt, new Date(`${addDays(today, -21)}T00:00:00Z`))));
  const latest = new Map<string, (typeof counts)[number]>();
  for (const row of counts) {
    if (row.count.expectedQty == null) continue;
    const key = `${row.count.outletId}|${row.count.itemId}`;
    const prev = latest.get(key);
    if (!prev || row.count.countedAt > prev.count.countedAt) latest.set(key, row);
  }
  const variances: InsightDraft[] = [];
  for (const row of latest.values()) {
    const expected = row.count.expectedQty ?? 0;
    const gap = round2(expected - row.count.qty);
    const impact = round2(Math.abs(gap) * (row.item.unitCost ?? 0));
    if (impact < VARIANCE_MIN) continue;
    variances.push({
      id: insightId("count_variance", row.count.outletId, row.item.id),
      outletId: row.count.outletId,
      itemId: row.item.id,
      kind: "count_variance",
      typeLabel: "Waste",
      headline: `${row.item.name} at ${row.outletName} counted ${gap > 0 ? "short" : "over"} the book`,
      detail: `Book ${expected} ${row.item.unit}, counted ${row.count.qty}. ${usd(impact)} ${gap > 0 ? "unaccounted" : "extra"}.`,
      impact,
      action: gap > 0 ? "add_to_order" : "lower_par",
      actionLabel: gap > 0 ? "Add to next order" : "Lower par",
      evidence: { expected, counted: row.count.qty, gap, unit: row.item.unit, short: gap },
      chart: [expected, row.count.qty],
    });
  }
  drafts.push(...variances.sort((a, b) => b.impact - a.impact).slice(0, 3));

  const history = await db
    .select({
      price: supplierPriceHistory,
      itemId: supplierItems.itemId,
      itemName: items.name,
      unit: items.unit,
    })
    .from(supplierPriceHistory)
    .innerJoin(supplierItems, eq(supplierItems.id, supplierPriceHistory.supplierItemId))
    .innerJoin(items, eq(items.id, supplierItems.itemId))
    .where(eq(supplierPriceHistory.orgId, orgId));
  const byItem = new Map<string, typeof history>();
  for (const row of history) {
    const list = byItem.get(row.itemId) ?? [];
    list.push(row);
    byItem.set(row.itemId, list);
  }
  for (const [itemId, rows] of byItem) {
    const ordered = [...rows].sort((a, b) => a.price.effectiveOn.localeCompare(b.price.effectiveOn));
    const prev = ordered.at(-2);
    const last = ordered.at(-1);
    if (!prev || !last || prev.price.unitPrice <= 0) continue;
    const rise = (last.price.unitPrice - prev.price.unitPrice) / prev.price.unitPrice;
    if (rise < PRICE_RISE_MIN) continue;
    let week = 0;
    for (let offset = 0; offset < 7; offset += 1) {
      for (const row of stock) {
        if (row.item.id !== itemId) continue;
        week += forecastQty(row.level.outletId, itemId, addDays(today, offset));
      }
    }
    const delta = last.price.unitPrice - prev.price.unitPrice;
    const impact = round2(week * delta);
    const sample = stock.find((row) => row.item.id === itemId);
    drafts.push({
      id: insightId("price_change", null, itemId),
      outletId: null,
      itemId,
      kind: "price_change",
      typeLabel: "Suppliers",
      headline: `${last.itemName} is up ${Math.round(rise * 1000) / 10}%`,
      detail: `${usd(prev.price.unitPrice)} to ${usd(last.price.unitPrice)} per ${last.unit}. About ${usd(impact)} on the next week's forecast.`,
      impact,
      action: "lower_par",
      actionLabel: "Lower par",
      evidence: {
        from: prev.price.unitPrice,
        to: last.price.unitPrice,
        rise,
        suggestedPar: sample ? Math.max(0, round2(sample.level.par * 0.9)) : null,
        outletId: sample?.level.outletId ?? null,
      },
      chart: ordered.map((row) => row.price.unitPrice),
    });
  }

  drafts.push(...(await foodCostInsights(ctx, today, salesSince, costOf, history, latestRiseOn(history) ?? addDays(today, -7))));

  return drafts.sort((a, b) => b.impact - a.impact);
}

function latestRiseOn(history: { price: { unitPrice: number; effectiveOn: string }; itemId: string }[]): string | null {
  let date: string | null = null;
  const byItem = new Map<string, typeof history>();
  for (const row of history) {
    const list = byItem.get(row.itemId) ?? [];
    list.push(row);
    byItem.set(row.itemId, list);
  }
  for (const rows of byItem.values()) {
    const ordered = [...rows].sort((a, b) => a.price.effectiveOn.localeCompare(b.price.effectiveOn));
    const prev = ordered.at(-2);
    const last = ordered.at(-1);
    if (prev && last && last.price.unitPrice > prev.price.unitPrice) {
      if (!date || last.price.effectiveOn > date) date = last.price.effectiveOn;
    }
  }
  return date;
}

async function foodCostInsights(
  ctx: ServiceContext,
  today: string,
  since: string,
  fallbackCost: (itemId: string) => number,
  history: { price: { unitPrice: number; effectiveOn: string }; itemId: string }[],
  split: string,
): Promise<InsightDraft[]> {
  const { db, orgId } = ctx;
  const sales = await db
    .select({
      outletId: posOrders.outletId,
      date: posOrders.businessDate,
      menuId: posOrderItems.menuItemId,
      qty: posOrderItems.qty,
      amount: posOrderItems.amount,
    })
    .from(posOrderItems)
    .innerJoin(posOrders, eq(posOrders.id, posOrderItems.posOrderId))
    .where(and(eq(posOrders.orgId, orgId), gte(posOrders.businessDate, since), lte(posOrders.businessDate, today)));

  const recipeRows = await db
    .select({ menuId: recipes.menuItemId, itemId: recipeLines.itemId, qty: recipeLines.qty })
    .from(recipeLines)
    .innerJoin(recipes, eq(recipes.id, recipeLines.recipeId))
    .where(eq(recipeLines.orgId, orgId));
  const recipeByMenu = new Map<string, { itemId: string; qty: number }[]>();
  for (const row of recipeRows) {
    const list = recipeByMenu.get(row.menuId) ?? [];
    list.push({ itemId: row.itemId, qty: row.qty });
    recipeByMenu.set(row.menuId, list);
  }
  const priceOn = (itemId: string, date: string) => {
    const matches = history
      .filter((row) => row.itemId === itemId && row.price.effectiveOn <= date)
      .sort((a, b) => b.price.effectiveOn.localeCompare(a.price.effectiveOn));
    return matches[0]?.price.unitPrice ?? fallbackCost(itemId);
  };

  const weeks = new Map<string, { revenue: number; cost: number }>();
  const windows = new Map<string, { before: { revenue: number; cost: number }; after: { revenue: number; cost: number } }>();
  for (const sale of sales) {
    const weekStart = addDays(sale.date, -new Date(`${sale.date}T00:00:00Z`).getUTCDay());
    const key = `${sale.outletId}|${weekStart}`;
    const bucket = weeks.get(key) ?? { revenue: 0, cost: 0 };
    const lines = recipeByMenu.get(sale.menuId) ?? [];
    const cost = lines.reduce((sum, line) => sum + sale.qty * line.qty * priceOn(line.itemId, sale.date), 0);
    bucket.revenue += sale.amount;
    bucket.cost += cost;
    weeks.set(key, bucket);
    const window = windows.get(sale.outletId) ?? {
      before: { revenue: 0, cost: 0 },
      after: { revenue: 0, cost: 0 },
    };
    const side = sale.date >= split ? window.after : window.before;
    side.revenue += sale.amount;
    side.cost += cost;
    windows.set(sale.outletId, window);
  }

  const outletNames = new Map(
    (await db.select({ id: outlets.id, name: outlets.name }).from(outlets).where(eq(outlets.orgId, orgId))).map(
      (row) => [row.id, row.name],
    ),
  );

  const found: InsightDraft[] = [];
  const outletIds = [...new Set([...weeks.keys()].map((key) => key.split("|")[0]!).filter(Boolean))];
  for (const outletId of outletIds) {
    const series = [...weeks.entries()]
      .filter(([key]) => key.startsWith(`${outletId}|`))
      .map(([key, value]) => ({
        week: key.split("|")[1]!,
        pct: value.revenue > 0 ? (value.cost / value.revenue) * 100 : 0,
        revenue: value.revenue,
      }))
      .sort((a, b) => a.week.localeCompare(b.week));
    if (series.length < 2) continue;
    const window = windows.get(outletId);
    if (!window || window.after.revenue <= 0 || window.before.revenue <= 0) continue;
    const latestPct = (window.after.cost / window.after.revenue) * 100;
    const baseline = (window.before.cost / window.before.revenue) * 100;
    const drift = latestPct - baseline;
    if (drift < FOOD_COST_DRIFT) continue;
    const impact = round2((window.after.revenue * drift) / 100);
    found.push({
      id: insightId("food_cost", outletId, null),
      outletId,
      itemId: null,
      kind: "food_cost",
      typeLabel: "Food cost",
      headline: `Food cost at ${outletNames.get(outletId) ?? outletId} drifted up`,
      detail: `Since the latest supplier price rise, food cost is ${latestPct.toFixed(1)}%, versus ${baseline.toFixed(1)}% before. About ${usd(impact)} on sales since then.`,
      impact,
      action: "lower_par",
      actionLabel: "Review pars",
      evidence: { latest: round2(latestPct), baseline: round2(baseline), drift: round2(drift), since: split },
      chart: series.slice(-5).map((row) => round2(row.pct)),
    });
  }
  return found;
}
