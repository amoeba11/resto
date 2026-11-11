import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  auditLog,
  createDb,
  DEMO_ORG_ID,
  DEMO_PATTERNS,
  forecasts,
  menuItems,
  posOrderItems,
  posOrders,
  purchaseOrders,
  poLines,
  recipes,
  seedDemo,
  stockCounts,
  stockLevels,
  supplierItems,
  supplierPriceHistory,
  suppliers,
  transfers,
  wasteLogs,
  type DbHandle,
} from "../src";

let handle: DbHandle;

beforeAll(async () => {
  handle = await createDb();
  await handle.migrate();
  await seedDemo(handle.db, { today: new Date("2026-03-13T12:00:00Z") });
});

afterAll(async () => {
  await handle.close();
});

describe("schema and seed", () => {
  it("loads the demo restaurant", async () => {
    const rows = await handle.db.select().from(suppliers).where(eq(suppliers.orgId, DEMO_ORG_ID));
    expect(rows.map((s) => s.name)).toContain("Coastal Dairy");
    const oat = await handle.db
      .select()
      .from(supplierItems)
      .where(eq(supplierItems.id, "si_coastal-dairy_oat-milk"));
    expect(oat[0]?.unitPrice).toBe(2.66);
    expect(oat[0]?.packSize).toBe(6);
  });

  it("is safe to run twice", async () => {
    const before = await handle.db.select().from(stockLevels);
    await seedDemo(handle.db, { today: new Date("2026-03-13T12:00:00Z") });
    const after = await handle.db.select().from(stockLevels);
    expect(after).toHaveLength(before.length);
  });

  it("writes forecasts with a weekend lift", async () => {
    const rows = await handle.db.select().from(forecasts).where(eq(forecasts.itemId, "whole-milk"));
    const roadhouse = rows.filter((r) => r.outletId === "roadhouse");
    const friday = roadhouse.find((r) => r.date === "2026-03-13");
    const monday = roadhouse.find((r) => r.date === "2026-03-16");
    expect(friday!.qty).toBeGreaterThan(monday!.qty);
  });

  it("enforces foreign keys and cascades order lines", async () => {
    await expect(
      handle.db.insert(purchaseOrders).values({
        orgId: DEMO_ORG_ID,
        outletId: "roadhouse",
        supplierId: "no-such-supplier",
        deliveryDate: "2026-03-14",
      }),
    ).rejects.toThrow();

    const [po] = await handle.db
      .insert(purchaseOrders)
      .values({
        orgId: DEMO_ORG_ID,
        outletId: "roadhouse",
        supplierId: "coastal-dairy",
        deliveryDate: "2026-03-14",
      })
      .returning();
    await handle.db.insert(poLines).values({
      orgId: DEMO_ORG_ID,
      poId: po!.id,
      itemId: "whole-milk",
      description: "Whole milk, 1 gal",
      unit: "gal",
      qtySuggested: 12,
      qtyOrdered: 12,
      unitPrice: 3.4,
    });
    expect(po!.id).toMatch(/^po_/);
    await handle.db.delete(purchaseOrders).where(eq(purchaseOrders.id, po!.id));
    expect(await handle.db.select().from(poLines).where(eq(poLines.poId, po!.id))).toHaveLength(0);
  });

  it("keeps the audit log append-only", async () => {
    const [row] = await handle.db
      .insert(auditLog)
      .values({
        orgId: DEMO_ORG_ID,
        actorType: "system",
        action: "test",
        subjectType: "test",
        subjectId: "1",
      })
      .returning();
    const rootMessage = async (run: () => Promise<unknown>) => {
      try {
        await run();
      } catch (error) {
        const cause = (error as { cause?: { message?: string } }).cause;
        return cause?.message ?? (error as Error).message;
      }
      return "no error";
    };
    expect(
      await rootMessage(() =>
        handle.db.update(auditLog).set({ action: "changed" }).where(eq(auditLog.id, row!.id)),
      ),
    ).toMatch(/append-only/);
    expect(
      await rootMessage(() => handle.db.delete(auditLog).where(eq(auditLog.id, row!.id))),
    ).toMatch(/append-only/);
  });
});

describe("sales, waste and price history", () => {
  it("keeps ordering stock untouched and flags the expiring overstock", async () => {
    const [milk] = await handle.db
      .select()
      .from(stockLevels)
      .where(eq(stockLevels.id, "stk_roadhouse_whole-milk"));
    expect(milk?.onHand).toBe(8);

    const [berries] = await handle.db
      .select()
      .from(stockLevels)
      .where(eq(stockLevels.id, "stk_roadhouse_strawberries"));
    expect(berries?.onHand).toBe(28);
    expect(berries?.par).toBe(6);
    expect(berries?.expiresOn).toBe("2026-03-15");
    const [offer] = await handle.db
      .select()
      .from(supplierItems)
      .where(eq(supplierItems.itemId, "strawberries"));
    expect(offer).toBeUndefined();
  });

  it("sells more pastrami on rye in the last week than the first", async () => {
    const rows = await handle.db
      .select({ date: posOrders.businessDate, qty: posOrderItems.qty })
      .from(posOrderItems)
      .innerJoin(posOrders, eq(posOrders.id, posOrderItems.posOrderId))
      .where(eq(posOrderItems.menuItemId, DEMO_PATTERNS.trendingDish));
    const dates = [...new Set(rows.map((row) => row.date))].sort();
    const sum = (days: string[]) =>
      rows.filter((row) => days.includes(row.date)).reduce((total, row) => total + row.qty, 0);
    const first = sum(dates.slice(0, 7));
    const last = sum(dates.slice(-7));
    expect(first).toBeGreaterThan(0);
    expect(last).toBeGreaterThan(first * 2);
  });

  it("wastes more romaine, by cost, than anything else", async () => {
    const rows = await handle.db
      .select({
        itemId: wasteLogs.itemId,
        cost: sql<number>`sum(${wasteLogs.cost})`,
      })
      .from(wasteLogs)
      .groupBy(wasteLogs.itemId);
    const romaine = Number(rows.find((row) => row.itemId === DEMO_PATTERNS.wasteItem)?.cost);
    const rest = rows
      .filter((row) => row.itemId !== DEMO_PATTERNS.wasteItem)
      .reduce((total, row) => total + Number(row.cost), 0);
    expect(romaine).toBeGreaterThan(rest);
  });

  it("records cheddar counts under the book quantity", async () => {
    const rows = await handle.db
      .select()
      .from(stockCounts)
      .where(eq(stockCounts.itemId, DEMO_PATTERNS.varianceItem));
    const roadhouse = rows.filter((row) => row.outletId === DEMO_PATTERNS.varianceOutlet);
    expect(roadhouse.length).toBeGreaterThanOrEqual(8);
    for (const row of roadhouse) {
      expect(row.expectedQty).toBe((row.qty ?? 0) + DEMO_PATTERNS.cheddarShortBy);
    }
  });

  it("steps the cod price up to the price on the supplier item", async () => {
    const history = await handle.db
      .select()
      .from(supplierPriceHistory)
      .where(eq(supplierPriceHistory.supplierItemId, DEMO_PATTERNS.priceRiseSupplierItem));
    const prices = history.map((row) => row.unitPrice).sort((a, b) => a - b);
    expect(prices).toEqual([9.4, 10.45, 11.5]);
    const [current] = await handle.db
      .select()
      .from(supplierItems)
      .where(eq(supplierItems.id, DEMO_PATTERNS.priceRiseSupplierItem));
    expect(current?.unitPrice).toBe(11.5);
  });

  it("gives every dish a recipe and records completed transfers", async () => {
    const dishes = await handle.db.select().from(menuItems);
    const recipeRows = await handle.db.select().from(recipes);
    expect(dishes.length).toBeGreaterThanOrEqual(10);
    expect(recipeRows).toHaveLength(dishes.length);
    const moved = await handle.db.select().from(transfers);
    expect(moved.map((row) => row.status)).toEqual(["completed", "completed"]);
  });
});
