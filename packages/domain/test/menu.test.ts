import { createDb, DEMO_MANAGER_ID, DEMO_ORG_ID, DEMO_OWNER_ID, menuItems, seedDemo, type DbHandle } from "@resto/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { decideApproval, engineerMenu, menuEngineering, requestMenuPrice, undoApproval, type MenuSignals } from "../src";

let handle: DbHandle;
const today = new Date("2026-03-13T12:00:00Z");
const ctx = () => ({ db: handle.db, orgId: DEMO_ORG_ID, now: () => today });

const line = (partial: Partial<MenuSignals["lines"][number]> & Pick<MenuSignals["lines"][number], "name">) => ({
  itemId: partial.name,
  qty: 1,
  unit: "lb",
  unitPrice: 1,
  priceRisePct: 0,
  priceDelta: 0,
  ...partial,
});

function dish(partial: Partial<MenuSignals> & Pick<MenuSignals, "id" | "recentQty" | "price">): MenuSignals {
  return {
    outletId: "deli",
    name: partial.id,
    category: "Plates",
    priorQty: partial.recentQty,
    lines: [line({ name: "Rye", unitPrice: 1, qty: 1 })],
    expiring: null,
    wasteIngredient: null,
    ...partial,
  };
}

beforeAll(async () => {
  handle = await createDb();
  await handle.migrate();
  await seedDemo(handle.db, { today });
});

afterAll(async () => {
  await handle.close();
});

describe("menu engineering rules", () => {
  it("reprices a plate when an ingredient price rise is large enough to matter", () => {
    const [board] = engineerMenu([
      dish({
        id: "fish",
        recentQty: 10,
        price: 21,
        lines: [line({ name: "Cod fillet", qty: 0.4, unitPrice: 11.5, priceRisePct: 10, priceDelta: 1.05 })],
      }),
    ]);
    expect(board!.action).toBe("reprice");
    expect(board!.suggestion).toContain("Cod fillet is up 10%");
    expect(board!.suggestion).toContain("$0.42");
  });

  it("drops a price-rise suggestion that adds less than $0.25 to the plate", () => {
    const [board] = engineerMenu([
      dish({
        id: "side",
        recentQty: 10,
        priorQty: 10,
        price: 8,
        lines: [line({ name: "Salt", qty: 0.01, unitPrice: 2, priceRisePct: 50, priceDelta: 0.5 })],
      }),
    ]);
    expect(board!.suggestion.startsWith("Reprice. Salt")).toBe(false);
  });

  it("runs a special for an expiring surplus the dish actually uses", () => {
    const [board] = engineerMenu([
      dish({
        id: "salad",
        recentQty: 40,
        price: 12,
        expiring: { name: "Strawberries", onHand: 28, unit: "qt", expiresOn: "2026-03-15" },
      }),
    ]);
    expect(board!.action).toBe("special");
    expect(board!.suggestion).toContain("Strawberries expires 2026-03-15");
  });

  it("cuts a portion only when the wasted ingredient is a real share of a weak dish", () => {
    const weak = engineerMenu([
      dish({ id: "low", recentQty: 5, price: 6, wasteIngredient: { name: "Romaine" } }),
      dish({ id: "high", recentQty: 50, price: 20 }),
    ]);
    expect(weak.find((row) => row.id === "low")!.action).toBe("portion");
    expect(weak.find((row) => row.id === "high")!.suggestion).not.toContain("Romaine");
  });
});

describe("menu engineering on the seeded menu", () => {
  it("classifies every dish from sales and recipe cost", async () => {
    const board = await menuEngineering(ctx(), "all");
    expect(board).toHaveLength(14);
    const popMedian = median(board.map((dish) => dish.recentQty));
    const marginMedian = median(board.map((dish) => dish.margin));
    for (const dish of board) {
      expect(dish.foodCostPct).toBeGreaterThan(0);
      expect(dish.foodCostPct).toBeLessThan(60);
      expect(dish.margin).toBeGreaterThan(0);
      expect(dish.soldPerWeek).toBeGreaterThan(0);
      expect(dish.suggestion.length).toBeGreaterThan(10);
      const popular = dish.recentQty >= popMedian;
      const profitable = dish.margin >= marginMedian;
      const quadrant = popular ? (profitable ? "Stars" : "Plowhorses") : profitable ? "Puzzles" : "Dogs";
      expect(dish.quadrant).toBe(quadrant);
    }
    expect(board.some((dish) => dish.suggestion.includes("Strawberries"))).toBe(false);
  });

  it("tells the fish fry to reprice after the cod rise, and sees pastrami climbing", async () => {
    const board = await menuEngineering(ctx(), "all");
    const fish = board.find((dish) => dish.id === "fish-fry")!;
    const pastrami = board.find((dish) => dish.id === "pastrami-rye")!;
    expect(fish.recipeCost).toBeCloseTo(4.83, 1);
    expect(fish.action).toBe("reprice");
    expect(fish.suggestion).toContain("Cod fillet");
    expect(fish.suggestedPrice).toBeCloseTo(21.42, 2);
    for (const dish of board) {
      if (dish.id === "fish-fry") continue;
      expect(dish.suggestedPrice).toBeNull();
    }
    expect(pastrami.trendPct).toBeGreaterThan(40);
    expect(pastrami.recentQty).toBeGreaterThan(pastrami.priorQty);
  });

  it("keeps each outlet on its own menu", async () => {
    const deli = await menuEngineering(ctx(), "deli");
    const roadhouse = await menuEngineering(ctx(), "roadhouse");
    expect(deli.every((dish) => dish.outletId === "deli")).toBe(true);
    expect(roadhouse.every((dish) => dish.outletId === "roadhouse")).toBe(true);
    expect(deli.find((dish) => dish.id === "fish-fry")).toBeUndefined();
    expect(roadhouse.find((dish) => dish.id === "reuben")).toBeUndefined();
  });

  it("holds the fish-fry price until the owner approves, and undo puts it back", async () => {
    const before = await handle.db.select().from(menuItems).where(eq(menuItems.id, "fish-fry"));
    expect(before[0]?.price).toBe(21);
    await expect(
      requestMenuPrice(ctx(), { menuItemId: "deli-coffee", memberId: DEMO_OWNER_ID }),
    ).rejects.toThrow(/no price change/);
    const approval = await requestMenuPrice(ctx(), { menuItemId: "fish-fry", memberId: DEMO_OWNER_ID });
    const still = await handle.db.select().from(menuItems).where(eq(menuItems.id, "fish-fry"));
    expect(still[0]?.price).toBe(21);
    await expect(
      decideApproval(ctx(), { approvalId: approval.id, decision: "approve", memberId: DEMO_MANAGER_ID }),
    ).rejects.toThrow(/can't decide/);
    await decideApproval(ctx(), { approvalId: approval.id, decision: "approve", memberId: DEMO_OWNER_ID });
    const raised = await handle.db.select().from(menuItems).where(eq(menuItems.id, "fish-fry"));
    expect(raised[0]?.price).toBeCloseTo(21.42, 2);
    await undoApproval(ctx(), { approvalId: approval.id, memberId: DEMO_OWNER_ID });
    const restored = await handle.db.select().from(menuItems).where(eq(menuItems.id, "fish-fry"));
    expect(restored[0]?.price).toBe(21);
  });
});

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}
