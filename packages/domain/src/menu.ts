/**
 * Menu engineering. Popularity and contribution margin come from POS sales and recipe cost.
 * A suggestion is added only when inventory or the sales trend gives a reason: a supplier
 * price rise on a recipe line, an expiring surplus the dish can use, a high-waste ingredient
 * that is a real share of the plate, or the dish's place in the matrix.
 */
import {
  approvals,
  items,
  menuItems,
  posOrderItems,
  posOrders,
  recipeLines,
  recipes,
  stockLevels,
  supplierItems,
  supplierPriceHistory,
  suppliers,
  wasteLogs,
} from "@resto/db";
import { and, eq, gte, lte } from "drizzle-orm";
import { audit } from "./audit";
import { addDays, isoDate } from "./dates";
import { nowOf, type ServiceContext } from "./context";
import { DomainError, notFound } from "./errors";
import { round2 } from "./text";

export type MenuAction = "keep" | "feature" | "reprice" | "portion" | "special" | "remove";
export type MenuQuadrant = "Stars" | "Plowhorses" | "Puzzles" | "Dogs";

export type MenuLine = {
  itemId: string;
  name: string;
  qty: number;
  unit: string;
  cost: number;
};

export type MenuDish = {
  id: string;
  outletId: string | null;
  name: string;
  category: string;
  price: number;
  soldPerWeek: number;
  recentQty: number;
  priorQty: number;
  trendPct: number;
  recipeCost: number;
  foodCostPct: number;
  margin: number;
  quadrant: MenuQuadrant;
  suggestion: string;
  action: MenuAction;
  /** Set only when an ingredient rise gives a specific new price. The price stays put until the owner approves. */
  suggestedPrice: number | null;
  x: number;
  y: number;
  recipe: MenuLine[];
};

export type MenuSignals = {
  id: string;
  outletId: string | null;
  name: string;
  category: string;
  price: number;
  recentQty: number;
  priorQty: number;
  lines: {
    itemId: string;
    name: string;
    qty: number;
    unit: string;
    unitPrice: number;
    /** Percent change from the previous price step. 0 when there is no history. */
    priceRisePct: number;
    /** Dollar change per unit from the previous price step. */
    priceDelta: number;
  }[];
  /** Surplus that expires within four days, on an ingredient this dish uses. */
  expiring: { name: string; onHand: number; unit: string; expiresOn: string } | null;
  /** Set when this ingredient is the outlet's top waste item and at least 15% of the plate. */
  wasteIngredient: { name: string } | null;
};

const usd = (n: number) => `$${round2(n).toFixed(2)}`;
const pct = (n: number) => `${Math.round(n)}%`;

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function scale(value: number, min: number, max: number): number {
  if (max === min) return 50;
  return Math.round(12 + ((value - min) / (max - min)) * 76);
}

export function engineerMenu(rows: MenuSignals[]): MenuDish[] {
  const scored = rows.map((row) => {
    const recipe = row.lines.map((line) => ({
      itemId: line.itemId,
      name: line.name,
      qty: line.qty,
      unit: line.unit,
      cost: round2(line.qty * line.unitPrice),
    }));
    const recipeCost = round2(recipe.reduce((sum, line) => sum + line.cost, 0));
    const margin = round2(row.price - recipeCost);
    const foodCostPct = row.price > 0 ? round2((recipeCost / row.price) * 100) : 0;
    const trendPct = row.priorQty > 0 ? round2(((row.recentQty - row.priorQty) / row.priorQty) * 100) : row.recentQty > 0 ? 100 : 0;
    const rise = row.lines
      .map((line) => ({ ...line, impact: round2(line.qty * line.priceDelta) }))
      .filter((line) => line.priceRisePct >= 5 && line.impact >= 0.25)
      .sort((a, b) => b.impact - a.impact)[0];
    return { row, recipe, recipeCost, margin, foodCostPct, trendPct, rise };
  });

  const popMedian = median(scored.map((row) => row.row.recentQty));
  const marginMedian = median(scored.map((row) => row.margin));
  const pops = scored.map((row) => row.row.recentQty);
  const margins = scored.map((row) => row.margin);

  return scored
    .map((row) => {
      const popular = row.row.recentQty >= popMedian;
      const profitable = row.margin >= marginMedian;
      const quadrant: MenuQuadrant = popular
        ? profitable
          ? "Stars"
          : "Plowhorses"
        : profitable
          ? "Puzzles"
          : "Dogs";
      const { suggestion, action } = suggest(row, quadrant, marginMedian);
      return {
        id: row.row.id,
        outletId: row.row.outletId,
        name: row.row.name,
        category: row.row.category,
        price: row.row.price,
        soldPerWeek: round2(row.row.recentQty / 4),
        recentQty: row.row.recentQty,
        priorQty: row.row.priorQty,
        trendPct: row.trendPct,
        recipeCost: row.recipeCost,
        foodCostPct: row.foodCostPct,
        margin: row.margin,
        quadrant,
        suggestion,
        action,
        suggestedPrice: row.rise ? round2(row.row.price + row.rise.impact) : null,
        x: scale(row.row.recentQty, Math.min(...pops), Math.max(...pops)),
        y: scale(row.margin, Math.min(...margins), Math.max(...margins)),
        recipe: row.recipe,
      };
    })
    .sort((a, b) => b.recentQty - a.recentQty);
}

function suggest(
  row: {
    row: MenuSignals;
    margin: number;
    trendPct: number;
    rise?: { name: string; priceRisePct: number; impact: number };
  },
  quadrant: MenuQuadrant,
  marginMedian: number,
): { suggestion: string; action: MenuAction } {
  const rise = row.rise;
  if (rise) {
    return {
      action: "reprice",
      suggestion: `Reprice. ${rise.name} is up ${pct(rise.priceRisePct)} and adds ${usd(rise.impact)} to each plate.`,
    };
  }
  const expiring = row.row.expiring;
  if (expiring) {
    return {
      action: "special",
      suggestion: `Run a special. ${expiring.name} expires ${expiring.expiresOn} with ${expiring.onHand} ${expiring.unit} still on hand.`,
    };
  }
  if (row.row.wasteIngredient && (quadrant === "Dogs" || quadrant === "Plowhorses")) {
    return {
      action: "portion",
      suggestion: `Cut the ${row.row.wasteIngredient.name} portion. It is the outlet's top waste item and a real share of this plate.`,
    };
  }
  if (quadrant === "Dogs" && row.trendPct <= -10) {
    return {
      action: "remove",
      suggestion: `Remove it from the weekday menu. Sales are down ${pct(Math.abs(row.trendPct))} and it sits below the menu on margin.`,
    };
  }
  if (quadrant === "Dogs") {
    return {
      action: "remove",
      suggestion: `Remove or rework it. It is below the menu on both popularity and the ${usd(marginMedian)} median margin.`,
    };
  }
  if (quadrant === "Plowhorses") {
    return {
      action: "reprice",
      suggestion: `Reprice. Guests order it, and each plate contributes ${usd(row.margin)}, under the ${usd(marginMedian)} median.`,
    };
  }
  if (quadrant === "Puzzles" && row.trendPct >= 15) {
    return {
      action: "feature",
      suggestion: `Feature it. Sales are up ${pct(row.trendPct)} and the margin is already above the menu.`,
    };
  }
  if (quadrant === "Puzzles") {
    return {
      action: "feature",
      suggestion: `Feature it. The margin clears the menu, and it sells below the popularity median.`,
    };
  }
  if (row.trendPct >= 15) {
    return {
      action: "feature",
      suggestion: `Feature it. Sales are up ${pct(row.trendPct)} and it is already a star.`,
    };
  }
  return {
    action: "keep",
    suggestion: `Keep it. It is popular and each plate contributes ${usd(row.margin)}, at or above the menu median.`,
  };
}

async function loadSignals(ctx: ServiceContext, outletId?: string | null): Promise<MenuSignals[]> {
  const today = isoDate(nowOf(ctx));
  const recentStart = addDays(today, -27);
  const priorEnd = addDays(recentStart, -1);
  const priorStart = addDays(priorEnd, -27);
  const menu = await ctx.db
    .select()
    .from(menuItems)
    .where(
      and(
        eq(menuItems.orgId, ctx.orgId),
        eq(menuItems.active, true),
        outletId && outletId !== "all" ? eq(menuItems.outletId, outletId) : undefined,
      ),
    );
  if (menu.length === 0) return [];

  const recipeRows = await ctx.db
    .select({ menuItemId: recipes.menuItemId, itemId: recipeLines.itemId, qty: recipeLines.qty, unit: recipeLines.unit, name: items.name })
    .from(recipeLines)
    .innerJoin(recipes, eq(recipes.id, recipeLines.recipeId))
    .innerJoin(items, eq(items.id, recipeLines.itemId))
    .where(eq(recipeLines.orgId, ctx.orgId));

  const catalog = await ctx.db.select({ id: items.id, unitCost: items.unitCost, unit: items.unit }).from(items).where(eq(items.orgId, ctx.orgId));
  const fallback = new Map(catalog.map((row) => [row.id, row.unitCost ?? 0]));
  const units = new Map(catalog.map((row) => [row.id, row.unit]));

  const offers = await ctx.db
    .select({ itemId: supplierItems.itemId, price: supplierItems.unitPrice, rank: supplierItems.rank, supplierItemId: supplierItems.id })
    .from(supplierItems)
    .innerJoin(suppliers, eq(suppliers.id, supplierItems.supplierId))
    .where(eq(supplierItems.orgId, ctx.orgId));
  const primary = new Map<string, { price: number; supplierItemId: string }>();
  for (const offer of offers.sort((a, b) => a.rank - b.rank)) {
    if (!primary.has(offer.itemId)) primary.set(offer.itemId, { price: offer.price, supplierItemId: offer.supplierItemId });
  }

  const history = await ctx.db
    .select({ supplierItemId: supplierPriceHistory.supplierItemId, price: supplierPriceHistory.unitPrice, on: supplierPriceHistory.effectiveOn })
    .from(supplierPriceHistory)
    .where(eq(supplierPriceHistory.orgId, ctx.orgId));
  const priceStep = (supplierItemId: string) => {
    const steps = history.filter((row) => row.supplierItemId === supplierItemId).sort((a, b) => a.on.localeCompare(b.on));
    if (steps.length < 2) return { pct: 0, delta: 0 };
    const prev = steps[steps.length - 2]!.price;
    const last = steps[steps.length - 1]!.price;
    if (prev <= 0) return { pct: 0, delta: 0 };
    return { pct: round2(((last - prev) / prev) * 100), delta: round2(last - prev) };
  };

  const sales = await ctx.db
    .select({ menuItemId: posOrderItems.menuItemId, qty: posOrderItems.qty, date: posOrders.businessDate })
    .from(posOrderItems)
    .innerJoin(posOrders, eq(posOrders.id, posOrderItems.posOrderId))
    .where(and(eq(posOrders.orgId, ctx.orgId), gte(posOrders.businessDate, priorStart), lte(posOrders.businessDate, today)));
  const sold = (menuItemId: string, from: string, to: string) =>
    round2(
      sales
        .filter((row) => row.menuItemId === menuItemId && row.date >= from && row.date <= to)
        .reduce((sum, row) => sum + row.qty, 0),
    );

  const wasteSince = new Date(`${addDays(today, -13)}T00:00:00Z`);
  const waste = await ctx.db
    .select({ itemId: wasteLogs.itemId, outletId: wasteLogs.outletId, cost: wasteLogs.cost })
    .from(wasteLogs)
    .where(and(eq(wasteLogs.orgId, ctx.orgId), gte(wasteLogs.loggedAt, wasteSince)));
  const wasteCost = new Map<string, number>();
  for (const row of waste) {
    const key = `${row.outletId}:${row.itemId}`;
    wasteCost.set(key, (wasteCost.get(key) ?? 0) + row.cost);
  }
  const topWaste = new Map<string, string>();
  const byOutlet = new Map<string, { itemId: string; cost: number }>();
  for (const [key, cost] of wasteCost) {
    const [outlet, itemId] = key.split(":");
    const current = byOutlet.get(outlet!);
    if (!current || cost > current.cost) byOutlet.set(outlet!, { itemId: itemId!, cost });
  }
  for (const [outlet, top] of byOutlet) {
    if (top.cost >= 20) topWaste.set(outlet, top.itemId);
  }

  const horizon = addDays(today, 4);
  const stock = await ctx.db
    .select({ outletId: stockLevels.outletId, itemId: stockLevels.itemId, onHand: stockLevels.onHand, par: stockLevels.par, expiresOn: stockLevels.expiresOn })
    .from(stockLevels)
    .where(eq(stockLevels.orgId, ctx.orgId));

  return menu.map((dish) => {
    const lines = recipeRows
      .filter((line) => line.menuItemId === dish.id)
      .map((line) => {
        const offer = primary.get(line.itemId);
        return {
          itemId: line.itemId,
          name: line.name,
          qty: line.qty,
          unit: line.unit,
          unitPrice: offer?.price ?? fallback.get(line.itemId) ?? 0,
          priceRisePct: offer ? priceStep(offer.supplierItemId).pct : 0,
          priceDelta: offer ? priceStep(offer.supplierItemId).delta : 0,
        };
      });
    const recipeCost = lines.reduce((sum, line) => sum + line.qty * line.unitPrice, 0);
    const wasteItemId = dish.outletId ? topWaste.get(dish.outletId) : undefined;
    const wasteLine = lines.find((line) => line.itemId === wasteItemId);
    const wasteShare = wasteLine && recipeCost > 0 ? (wasteLine.qty * wasteLine.unitPrice) / recipeCost : 0;
    const expiringRow = stock
      .filter(
        (row) =>
          row.outletId === dish.outletId &&
          row.expiresOn &&
          row.expiresOn <= horizon &&
          row.onHand > row.par &&
          lines.some((line) => line.itemId === row.itemId),
      )
      .sort((a, b) => (a.expiresOn ?? "").localeCompare(b.expiresOn ?? ""))[0];
    const expiringLine = expiringRow ? lines.find((line) => line.itemId === expiringRow.itemId) : undefined;
    return {
      id: dish.id,
      outletId: dish.outletId,
      name: dish.name,
      category: dish.category,
      price: dish.price,
      recentQty: sold(dish.id, recentStart, today),
      priorQty: sold(dish.id, priorStart, priorEnd),
      lines,
      expiring: expiringRow && expiringLine
        ? { name: expiringLine.name, onHand: expiringRow.onHand, unit: units.get(expiringRow.itemId) ?? expiringLine.unit, expiresOn: expiringRow.expiresOn! }
        : null,
      wasteIngredient: wasteLine && wasteShare >= 0.15 ? { name: wasteLine.name } : null,
    };
  });
}

export async function menuEngineering(ctx: ServiceContext, outletId?: string | null): Promise<MenuDish[]> {
  return engineerMenu(await loadSignals(ctx, outletId));
}

export async function menuDish(ctx: ServiceContext, id: string): Promise<MenuDish> {
  const board = await menuEngineering(ctx, "all");
  const dish = board.find((row) => row.id === id);
  if (!dish) throw notFound("Dish", id);
  return dish;
}

/** Asks the owner to change a menu price. The price does not move until they approve. */
export async function requestMenuPrice(ctx: ServiceContext, input: { menuItemId: string; memberId: string }) {
  const dish = await menuDish(ctx, input.menuItemId);
  if (dish.suggestedPrice == null) {
    throw new DomainError("invalid_input", "This dish has no price change backed by an ingredient cost increase");
  }
  const [pending] = await ctx.db
    .select()
    .from(approvals)
    .where(
      and(
        eq(approvals.orgId, ctx.orgId),
        eq(approvals.kind, "menu_price"),
        eq(approvals.subjectId, dish.id),
        eq(approvals.status, "pending"),
      ),
    );
  if (pending) return pending;
  const [row] = await ctx.db
    .insert(approvals)
    .values({
      orgId: ctx.orgId,
      outletId: dish.outletId,
      agent: "insights",
      kind: "menu_price",
      title: `Reprice ${dish.name} to $${dish.suggestedPrice.toFixed(2)}`,
      reason: dish.suggestion,
      value: dish.suggestedPrice,
      subjectType: "menu_item",
      subjectId: dish.id,
      payload: { from: dish.price, to: dish.suggestedPrice },
    })
    .returning();
  await audit(ctx.db, ctx.orgId, { type: "user", memberId: input.memberId }, "menu.reprice_requested", {
    type: "menu_item",
    id: dish.id,
  }, { from: dish.price, to: dish.suggestedPrice, approvalId: row!.id });
  return row!;
}
