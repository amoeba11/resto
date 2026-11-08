/**
 * 5.1 Calculate need: stock, forecast and par for one outlet.
 *
 * For each item, with its primary supplier's lead time:
 *   usage before delivery = forecast from today until the delivery date
 *   projected on hand     = max(0, on hand + orders arriving earlier − usage before delivery)
 *                           + orders arriving the same day
 *   target                = max(par, forecast on the delivery day × (1 + buffer))
 *   need                  = target − projected on hand, rounded up to whole cases
 */
import {
  forecasts,
  items,
  poLines,
  purchaseOrders,
  stockLevels,
  supplierItems,
  suppliers,
  type LineExplanation,
} from "@resto/db";
import { and, asc, eq, gte, inArray, lt, lte } from "drizzle-orm";
import { nowOf, type ServiceContext } from "../context";
import { addDays, isoDate } from "../dates";
import { round3 } from "../text";

/** Orders that will arrive and count as stock. Drafts awaiting approval do not. */
export const ON_ORDER_STATUSES = ["approved", "sent", "confirmed", "out_for_delivery"] as const;

export type NeedLine = {
  itemId: string;
  description: string;
  unit: string;
  supplierId: string;
  supplierName: string;
  unitPrice: number;
  packSize: number;
  deliveryDate: string;
  qty: number;
  explanation: LineExplanation;
};

export type NeedOptions = {
  outletId: string;
  /** Only items whose primary supplier is this one. */
  supplierId?: string;
  /** Safety buffer on top of forecast demand. Default 10%. */
  buffer?: number;
  /** Days of demand each order covers. Default 1 (daily ordering). */
  coverDays?: number;
};

export async function calculateNeed(
  ctx: ServiceContext,
  options: NeedOptions,
): Promise<NeedLine[]> {
  const { db, orgId } = ctx;
  const buffer = options.buffer ?? 0.1;
  const coverDays = options.coverDays ?? 1;
  const today = isoDate(nowOf(ctx));

  const stock = await db
    .select({ level: stockLevels, item: items })
    .from(stockLevels)
    .innerJoin(items, eq(items.id, stockLevels.itemId))
    .where(and(eq(stockLevels.orgId, orgId), eq(stockLevels.outletId, options.outletId)));
  if (!stock.length) return [];
  const itemIds = stock.map((s) => s.item.id);

  // Primary supplier per item: the lowest rank.
  const offers = await db
    .select({ offer: supplierItems, supplier: suppliers })
    .from(supplierItems)
    .innerJoin(suppliers, eq(suppliers.id, supplierItems.supplierId))
    .where(and(eq(supplierItems.orgId, orgId), inArray(supplierItems.itemId, itemIds)))
    .orderBy(asc(supplierItems.rank));
  const primary = new Map<string, (typeof offers)[number]>();
  for (const o of offers) if (!primary.has(o.offer.itemId)) primary.set(o.offer.itemId, o);

  const horizonEnd = addDays(today, 14 + coverDays);
  const forecastRows = await db
    .select()
    .from(forecasts)
    .where(
      and(
        eq(forecasts.orgId, orgId),
        eq(forecasts.outletId, options.outletId),
        inArray(forecasts.itemId, itemIds),
        gte(forecasts.date, today),
        lt(forecasts.date, horizonEnd),
      ),
    );
  const forecastFor = (itemId: string, date: string) =>
    forecastRows.find((f) => f.itemId === itemId && f.date === date);

  const onOrderRows = await db
    .select({ line: poLines, order: purchaseOrders })
    .from(poLines)
    .innerJoin(purchaseOrders, eq(purchaseOrders.id, poLines.poId))
    .where(
      and(
        eq(purchaseOrders.orgId, orgId),
        eq(purchaseOrders.outletId, options.outletId),
        inArray(purchaseOrders.status, [...ON_ORDER_STATUSES]),
        inArray(poLines.itemId, itemIds),
        lte(purchaseOrders.deliveryDate, horizonEnd),
      ),
    );

  const lines: NeedLine[] = [];
  for (const { level, item } of stock) {
    const source = primary.get(item.id);
    if (!source) continue;
    if (options.supplierId && source.supplier.id !== options.supplierId) continue;

    const deliveryDate = addDays(today, source.supplier.leadTimeDays);
    const usageBeforeDelivery = sumForecast(item.id, today, deliveryDate);
    const coverEnd = addDays(deliveryDate, coverDays);
    const demand = sumForecast(item.id, deliveryDate, coverEnd);
    const hasForecast = forecastFor(item.id, deliveryDate) !== undefined;
    const incoming = (match: (date: string) => boolean) =>
      onOrderRows
        .filter((r) => r.line.itemId === item.id && match(r.order.deliveryDate))
        .reduce((sum, r) => sum + (r.line.qtyConfirmed ?? r.line.qtyOrdered), 0);
    // Orders landing before our delivery day can cover the use in between; ones landing on the
    // same day arrive after that use, so they are added once stock has been used down.
    const arrivingEarlier = incoming((date) => date < deliveryDate);
    const arrivingSameDay = incoming((date) => date === deliveryDate);
    const onOrder = arrivingEarlier + arrivingSameDay;

    const projectedOnHand =
      Math.max(0, level.onHand + arrivingEarlier - usageBeforeDelivery) + arrivingSameDay;
    const target = Math.max(level.par, demand * (1 + buffer));
    const rawNeed = target - projectedOnHand;
    const packSize = source.offer.packSize > 0 ? source.offer.packSize : 1;
    const qty = rawNeed > 0.0005 ? Math.ceil(round3(rawNeed / packSize) - 1e-9) * packSize : 0;
    if (qty <= 0) continue;

    lines.push({
      itemId: item.id,
      description: item.name,
      unit: item.unit,
      supplierId: source.supplier.id,
      supplierName: source.supplier.name,
      unitPrice: source.offer.unitPrice,
      packSize,
      deliveryDate,
      qty: round3(qty),
      explanation: {
        forecast: round3(demand),
        forecastDays: coverDays,
        forecastSource: hasForecast ? "forecast" : "par_only",
        buffer,
        par: level.par,
        onHand: level.onHand,
        onOrder: round3(onOrder),
        usageBeforeDelivery: round3(usageBeforeDelivery),
        projectedOnHand: round3(projectedOnHand),
        target: round3(target),
        rawNeed: round3(rawNeed),
        packSize,
      },
    });
  }
  return lines;

  function sumForecast(itemId: string, from: string, to: string): number {
    let total = 0;
    for (let d = from; d < to; d = addDays(d, 1)) total += forecastFor(itemId, d)?.qty ?? 0;
    return total;
  }
}

/** Plain-words answer to "Why this quantity?" for one line. */
export function explainLine(line: {
  unit: string;
  qty: number;
  explanation: LineExplanation;
}): string {
  const e = line.explanation;
  const n = (v: number) => `${round3(v)}`;
  const targetWhy =
    e.forecastSource === "par_only"
      ? "your par level (no forecast yet)"
      : e.target === e.par && e.par > e.forecast * (1 + e.buffer)
        ? `your par level, which is above forecast use of ${n(e.forecast)} plus ${Math.round(e.buffer * 100)}%`
        : `forecast use of ${n(e.forecast)} plus a ${Math.round(e.buffer * 100)}% buffer`;
  const stock = [`${n(e.onHand)} on hand`];
  if (e.onOrder > 0) stock.push(`+ ${n(e.onOrder)} on order`);
  if (e.usageBeforeDelivery > 0) stock.push(`− ${n(e.usageBeforeDelivery)} used before it arrives`);
  const rounding = e.packSize > 1 ? `, rounded up to cases of ${n(e.packSize)}` : "";
  return (
    `Target ${n(e.target)} ${line.unit} from ${targetWhy}. ` +
    `Expected stock on arrival ${n(e.projectedOnHand)} (${stock.join(" ")}). ` +
    `Order ${n(line.qty)} ${line.unit}${rounding}.`
  );
}
