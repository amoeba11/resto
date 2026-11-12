import { agentLimits, createDb, DEMO_MANAGER_ID, DEMO_ORG_ID, DEMO_OWNER_ID, seedDemo, type DbHandle } from "@resto/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseScenario } from "@resto/shared";
import { answerQuestion, listAgentSettings, listInventory, listWaste, prepSheet, profitAndLoss, requireOwner, scopeOutlet, searchWorkspace, updateAgentSettings, whatIfMoves, workspace } from "../src";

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
    const month = await profitAndLoss(ctx(), "all", 28);
    expect(month.revenue).toBeGreaterThan(pnl.revenue);
    expect(month.cogs).toBeGreaterThan(pnl.cogs);
    expect(pnl.priorRevenue).toBeGreaterThan(0);
    if (pnl.revenue > pnl.priorRevenue) expect(pnl.revenueChangePct).toBeGreaterThan(0);
    if (pnl.revenue < pnl.priorRevenue) expect(pnl.revenueChangePct).toBeLessThan(0);
    const moves = [
      ["Revenue", Math.abs(pnl.revenueChangePct)],
      ["Recipe cost", Math.abs(pnl.cogsChangePct)],
      ["Waste", Math.abs(pnl.wasteChangePct)],
    ].sort((a, b) => Number(b[1]) - Number(a[1]));
    expect(pnl.commentary.startsWith(String(moves[0]?.[0]))).toBe(true);
  });

  it("lists prep from tomorrow's forecast", async () => {
    const tomorrow = await prepSheet(ctx(), "roadhouse", "2026-03-14");
    const later = await prepSheet(ctx(), "roadhouse", "2026-03-16");
    expect(tomorrow.date).toBe("2026-03-14");
    expect(later.date).toBe("2026-03-16");
    expect(tomorrow.items.length).toBeGreaterThan(3);
    expect(later.items.some((item) => item.qty !== tomorrow.items.find((row) => row.id === item.id)?.qty) || later.items.length !== tomorrow.items.length).toBe(true);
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

  it("reports the cheddar count short of the book and a real backup supplier", async () => {
    const rows = await listInventory(ctx());
    const cheddar = rows.find((row) => row.outletId === "roadhouse" && row.itemId === "cheddar");
    expect(cheddar?.variance).toBe(-4);
    expect(cheddar?.backupSupplier).toBe("Meadow Co.");
    const berries = rows.find((row) => row.itemId === "strawberries");
    expect(berries?.supplierId).toBeNull();
  });

  it("states a supplier rise in dollars taken from the week's recipe cost", () => {
    const moves = whatIfMoves({ supplierChangePct: 10, baseSpend: 1000, baseFoodPct: 21.3, scenarioFoodPct: 22.1 });
    expect(moves).toHaveLength(1);
    expect(moves[0]?.label).toContain("$100.00");
    expect(moves[0]?.effect).toContain("21.3%");
    expect(whatIfMoves({ supplierChangePct: 0, baseSpend: 1000, baseFoodPct: 21, scenarioFoodPct: 21 })).toEqual([]);
    expect(
      whatIfMoves({ supplierChangePct: 0, menuChangePct: 5, baseSpend: 1000, baseFoodPct: 21, scenarioFoodPct: 20.4 })[0]?.label,
    ).toBe("Menu prices up 5%");
  });

  it("lists the seeded outlets and the owner and Deli manager", async () => {
    const settings = await workspace(ctx());
    expect(settings.outlets).toEqual(
      expect.arrayContaining([
        { id: "deli", name: "Deli", address: "422 Detroit St" },
        { id: "roadhouse", name: "Roadhouse", address: "2501 Jackson Rd" },
      ]),
    );
    expect(settings.members).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "mem_daniel", name: "Daniel Brooks", role: "owner", outletId: null }),
        expect.objectContaining({ id: "mem_ana", name: "Ana Ruiz", role: "manager", outletId: "deli" }),
      ]),
    );
    await expect(requireOwner(ctx(), DEMO_MANAGER_ID)).rejects.toThrow(/owner-only/);
    await expect(requireOwner(ctx(), DEMO_OWNER_ID)).resolves.toMatchObject({ role: "owner" });
    await expect(scopeOutlet(ctx(), DEMO_MANAGER_ID, "all")).resolves.toBe("deli");
    await expect(scopeOutlet(ctx(), DEMO_MANAGER_ID, "roadhouse")).rejects.toThrow(/own outlet/);
    await expect(scopeOutlet(ctx(), DEMO_OWNER_ID, "roadhouse")).resolves.toBe("roadhouse");
    await expect(scopeOutlet(ctx(), DEMO_OWNER_ID, "all")).resolves.toBeNull();
  });

  it("answers where waste is highest from the log, and only the caller's outlet", async () => {
    const logs = await listWaste(ctx());
    const top = topWaste(logs);
    const owner = await answerQuestion(ctx(), DEMO_OWNER_ID, "Where is waste highest?");
    expect(owner.answer).toContain(top.name);
    expect(owner.answer).toContain(`$${top.cost.toFixed(2)}`);
    const deli = topWaste(logs.filter((log) => log.outletId === "deli"));
    const manager = await answerQuestion(ctx(), DEMO_MANAGER_ID, "Where is waste highest?");
    expect(manager.answer).toContain(deli.name);
    expect(manager.answer).toContain("Deli");
    expect(manager.answer).not.toContain("Roadhouse");
    const unknown = await answerQuestion(ctx(), DEMO_OWNER_ID, "What is the meaning of brunch?");
    expect(unknown.answer).toContain("won't guess");
  });

  it("finds a dish, a regular, and an item by name, and hides the other outlet", async () => {
    const pastrami = await searchWorkspace(ctx(), DEMO_OWNER_ID, "pastrami");
    expect(pastrami.some((hit) => hit.route === "dish:pastrami-rye")).toBe(true);
    const lena = await searchWorkspace(ctx(), DEMO_OWNER_ID, "lena");
    expect(lena.some((hit) => hit.route === "customer:cus_lena")).toBe(true);
    const romaine = await searchWorkspace(ctx(), DEMO_OWNER_ID, "romaine");
    expect(romaine.some((hit) => hit.route.startsWith("item:"))).toBe(true);
    expect(await searchWorkspace(ctx(), DEMO_OWNER_ID, "a")).toEqual([]);
    const theo = await searchWorkspace(ctx(), DEMO_MANAGER_ID, "theo");
    expect(theo.some((hit) => hit.route === "customer:cus_theo")).toBe(false);
    const reuben = await searchWorkspace(ctx(), DEMO_MANAGER_ID, "reuben");
    expect(reuben.some((hit) => hit.route === "dish:reuben")).toBe(true);
    expect(reuben.some((hit) => hit.route === "dish:fish-fry")).toBe(false);
  });

  it("reads a what-if sentence into a supplier or menu move and refuses the rest", () => {
    expect(parseScenario("What if dairy prices rise 10%?")).toEqual({ supplierChangePct: 10 });
    expect(parseScenario("What if supplier prices fall 8%?")).toEqual({ supplierChangePct: -8 });
    expect(parseScenario("Raise menu prices 5%")).toEqual({ menuChangePct: 5 });
    expect(parseScenario("What if we add a 5th outlet?")).toBeNull();
    expect(parseScenario("Rainy weekend")).toEqual({ coversFactor: 0.85 });
  });
});

function topWaste(logs: { outletId: string; itemId: string; item: string; outletName: string; cost: number }[]) {
  const totals = new Map<string, { name: string; outlet: string; cost: number }>();
  for (const log of logs) {
    const key = `${log.outletId}:${log.itemId}`;
    const current = totals.get(key) ?? { name: log.item, outlet: log.outletName, cost: 0 };
    current.cost = Math.round((current.cost + log.cost) * 100) / 100;
    totals.set(key, current);
  }
  return [...totals.values()].sort((a, b) => b.cost - a.cost || a.name.localeCompare(b.name))[0]!;
}
