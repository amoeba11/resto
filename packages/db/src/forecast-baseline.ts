/**
 * Moving-average demand by outlet, ingredient and day of week.
 *
 * This lives next to the seed, which has to run it. Putting it in `@resto/domain` forced
 * `packages/db` to depend on domain (and on ExcelJS) and the test worker was killed.
 * `@resto/domain` re-exports `rebuildForecasts` so the rest of the app calls domain.
 *
 * For each dish, average the portions sold on that weekday, then multiply by the recipe.
 * The ordering agent only reads the forecasts table. An item with no recipe usage is written
 * as 0, so par still drives its order.
 */
import { and, eq, lte } from "drizzle-orm";
import type { Db } from "./client";
import {
  forecasts,
  menuItems,
  posOrderItems,
  posOrders,
  recipeLines,
  recipes,
  stockLevels,
} from "./schema";

const HORIZON_DAYS = 14;

const round1 = (n: number) => Math.round(n * 10) / 10;

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return isoDate(d);
}

export type ForecastContext = { db: Db; orgId: string; now?: () => Date };

export async function rebuildForecasts(
  ctx: ForecastContext,
  options: { horizonDays?: number } = {},
): Promise<number> {
  const horizon = options.horizonDays ?? HORIZON_DAYS;
  const today = isoDate(ctx.now ? ctx.now() : new Date());
  const { db, orgId } = ctx;

  const dishes = await db
    .select({
      menuId: menuItems.id,
      outletId: menuItems.outletId,
      recipeId: recipes.id,
    })
    .from(menuItems)
    .innerJoin(recipes, eq(recipes.menuItemId, menuItems.id))
    .where(eq(menuItems.orgId, orgId));

  const lines = await db.select().from(recipeLines).where(eq(recipeLines.orgId, orgId));
  const linesByRecipe = new Map<string, { itemId: string; qty: number }[]>();
  for (const line of lines) {
    const list = linesByRecipe.get(line.recipeId) ?? [];
    list.push({ itemId: line.itemId, qty: line.qty });
    linesByRecipe.set(line.recipeId, list);
  }

  const sales = await db
    .select({
      outletId: posOrders.outletId,
      date: posOrders.businessDate,
      menuId: posOrderItems.menuItemId,
      qty: posOrderItems.qty,
    })
    .from(posOrderItems)
    .innerJoin(posOrders, eq(posOrders.id, posOrderItems.posOrderId))
    .where(and(eq(posOrders.orgId, orgId), lte(posOrders.businessDate, today)));

  const daily = new Map<string, number>();
  for (const row of sales) {
    const key = `${row.outletId}|${row.menuId}|${row.date}`;
    daily.set(key, (daily.get(key) ?? 0) + row.qty);
  }

  const byWeekday = new Map<string, { sum: number; days: number }>();
  for (const [key, qty] of daily) {
    const [outletId, menuId, date] = key.split("|");
    if (!outletId || !menuId || !date) continue;
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    const bucket = `${outletId}|${menuId}|${weekday}`;
    const current = byWeekday.get(bucket) ?? { sum: 0, days: 0 };
    current.sum += qty;
    current.days += 1;
    byWeekday.set(bucket, current);
  }

  const average = (outletId: string, menuId: string, weekday: number) => {
    const bucket = byWeekday.get(`${outletId}|${menuId}|${weekday}`);
    return bucket && bucket.days > 0 ? bucket.sum / bucket.days : 0;
  };

  const usage = new Map<string, number>();
  for (const dish of dishes) {
    if (!dish.outletId) continue;
    const recipe = linesByRecipe.get(dish.recipeId) ?? [];
    for (let weekday = 0; weekday < 7; weekday += 1) {
      const portions = average(dish.outletId, dish.menuId, weekday);
      if (portions <= 0) continue;
      for (const line of recipe) {
        const key = `${dish.outletId}|${line.itemId}|${weekday}`;
        usage.set(key, (usage.get(key) ?? 0) + portions * line.qty);
      }
    }
  }

  const stock = await db
    .select({ outletId: stockLevels.outletId, itemId: stockLevels.itemId })
    .from(stockLevels)
    .where(eq(stockLevels.orgId, orgId));

  const rows = stock.flatMap((level) =>
    Array.from({ length: horizon }, (_, offset) => {
      const date = addDays(today, offset);
      const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
      const qty = usage.get(`${level.outletId}|${level.itemId}|${weekday}`) ?? 0;
      return {
        orgId,
        outletId: level.outletId,
        itemId: level.itemId,
        date,
        qty: round1(qty),
        source: "baseline" as const,
      };
    }),
  );

  await db.delete(forecasts).where(eq(forecasts.orgId, orgId));
  const size = 250;
  for (let i = 0; i < rows.length; i += size) {
    await db.insert(forecasts).values(rows.slice(i, i + size));
  }
  return rows.length;
}
