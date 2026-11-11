import { agentLimits, createDb, DEMO_ORG_ID, DEMO_OWNER_ID, seedDemo, type DbHandle } from "@resto/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listAgentSettings, prepSheet, profitAndLoss, updateAgentSettings } from "../src";

let handle: DbHandle;
const today = new Date("2026-03-13T12:00:00Z");
const ctx = () => ({ db: handle.db, orgId: DEMO_ORG_ID, now: () => today });

beforeAll(async () => {
  handle = await createDb();
  await handle.migrate();
  await seedDemo(handle.db, { today });
});

afterAll(async () => {
  await handle.close();
});

describe("owner pages", () => {
  it("builds a P&L from the last week of sales", async () => {
    const pnl = await profitAndLoss(ctx(), "all");
    expect(pnl.revenue).toBeGreaterThan(1000);
    expect(pnl.cogs).toBeGreaterThan(0);
    expect(pnl.foodCostPct).toBeGreaterThan(0);
    expect(pnl.foodCostPct).toBeLessThan(80);
  });

  it("lists prep from tomorrow's forecast", async () => {
    const sheet = await prepSheet(ctx(), "roadhouse", "2026-03-14");
    expect(sheet.items.length).toBeGreaterThan(3);
    expect(sheet.items.some((item) => item.qty > 0)).toBe(true);
  });

  it("saves an ordering spend cap", async () => {
    const updated = await updateAgentSettings(ctx(), {
      agent: "ordering",
      memberId: DEMO_OWNER_ID,
      spendCapPerOrder: 650,
    });
    expect(updated.spendCapPerOrder).toBe(650);
    const settings = await listAgentSettings(ctx());
    expect(settings.limits.find((row) => row.agent === "ordering")?.spendCapPerOrder).toBe(650);
    const [row] = await handle.db.select().from(agentLimits).where(eq(agentLimits.id, "lim_ordering_all"));
    expect(row?.spendCapPerOrder).toBe(650);
  });
});
