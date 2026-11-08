import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  auditLog,
  createDb,
  DEMO_ORG_ID,
  forecasts,
  purchaseOrders,
  poLines,
  seedDemo,
  stockLevels,
  supplierItems,
  suppliers,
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
    const riverside = rows.filter((r) => r.outletId === "riverside");
    const friday = riverside.find((r) => r.date === "2026-03-13");
    const monday = riverside.find((r) => r.date === "2026-03-16");
    expect(friday!.qty).toBeGreaterThan(monday!.qty);
  });

  it("enforces foreign keys and cascades order lines", async () => {
    await expect(
      handle.db.insert(purchaseOrders).values({
        orgId: DEMO_ORG_ID,
        outletId: "riverside",
        supplierId: "no-such-supplier",
        deliveryDate: "2026-03-14",
      }),
    ).rejects.toThrow();

    const [po] = await handle.db
      .insert(purchaseOrders)
      .values({
        orgId: DEMO_ORG_ID,
        outletId: "riverside",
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
