import { createDb, DEMO_ORG_ID, DEMO_OWNER_ID, auditLog, insights, seedDemo, stockLevels, type DbHandle } from "@resto/db";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { actOnInsight, detectInsights, feedbackInsight, listWaste, saveInsights, summarizeWaste } from "../src";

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

describe("insights", () => {
  it("finds the seeded patterns and keeps the dollars in the evidence", async () => {
    const drafts = await detectInsights(ctx());
    const berries = drafts.find((row) => row.kind === "expiring" && row.itemId === "strawberries");
    expect(berries?.impact).toBeGreaterThan(100);
    expect(berries?.action).toBe("suggest_special");
    expect(berries?.detail).toContain(berries!.impact.toFixed(2));

    const waste = drafts.find((row) => row.kind === "waste" && row.itemId === "romaine");
    expect(waste?.impact).toBeGreaterThan(20);

    const cheddar = drafts.find((row) => row.kind === "count_variance" && row.itemId === "cheddar");
    expect(cheddar?.evidence).toMatchObject({ gap: 4 });

    const cod = drafts.find((row) => row.kind === "price_change" && row.itemId === "cod");
    expect(cod?.evidence).toMatchObject({ from: 10.45, to: 11.5 });
    expect(drafts.some((row) => row.kind === "food_cost")).toBe(true);
  });

  it("saves once, and a second run does not duplicate open rows", async () => {
    const drafts = await detectInsights(ctx());
    const first = await saveInsights(ctx(), drafts);
    const again = await saveInsights(ctx(), drafts);
    expect(again).toBe(first);
    const rows = await handle.db.select().from(insights).where(eq(insights.orgId, DEMO_ORG_ID));
    const open = rows.filter((row) => row.status === "open");
    expect(open).toHaveLength(first);
    expect(new Set(open.map((row) => row.id)).size).toBe(open.length);
  });

  it("records feedback without dismissing the finding or changing its dollars", async () => {
    const [row] = await handle.db.select().from(insights).where(eq(insights.status, "open"));
    const before = row!.impact;
    const result = await feedbackInsight(ctx(), row!.id, DEMO_OWNER_ID, true);
    expect(result).toMatchObject({ id: row!.id, status: "open", useful: true });
    const [after] = await handle.db.select().from(insights).where(eq(insights.id, row!.id));
    expect(after?.status).toBe("open");
    expect(after?.impact).toBe(before);
    const notes = await handle.db.select().from(auditLog).where(eq(auditLog.action, "insights.feedback"));
    expect(notes.some((note) => note.subjectId === row!.id)).toBe(true);
  });

  it("sums waste by outlet and reason without inventing a week", async () => {
    const logs = await listWaste(ctx());
    const summary = summarizeWaste(logs);
    const total = Math.round(logs.reduce((sum, log) => sum + log.cost, 0) * 100) / 100;
    const outlets = Math.round(summary.byOutlet.reduce((sum, row) => sum + row.cost, 0) * 100) / 100;
    const reasons = Math.round(summary.byReason.reduce((sum, row) => sum + row.cost, 0) * 100) / 100;
    expect(outlets).toBe(total);
    expect(reasons).toBe(total);
    expect(summary.byOutlet.map((row) => row.name).sort()).toEqual(["Deli", "Roadhouse"]);
    expect(summary.byReason.some((row) => row.reason === "overprepped" && row.cost > 0)).toBe(true);
    expect(summary.byWeek.length).toBeGreaterThan(4);
  });

  it("hands a special to promotions without sending anything", async () => {
    const [row] = await handle.db
      .select()
      .from(insights)
      .where(and(eq(insights.kind, "expiring"), eq(insights.itemId, "strawberries")));
    const result = await actOnInsight(ctx(), { insightId: row!.id, memberId: DEMO_OWNER_ID });
    expect(result.summary).toMatch(/Promotions/);
    expect(result.approvalId).toBeUndefined();
  });

  it("lowers a par when that is the action", async () => {
    const drafts = await detectInsights(ctx());
    await saveInsights(ctx(), drafts);
    const [price] = await handle.db.select().from(insights).where(eq(insights.kind, "price_change"));
    expect(price?.action).toBe("lower_par");
    const before = await handle.db.select().from(stockLevels).where(eq(stockLevels.itemId, "cod"));
    const result = await actOnInsight(ctx(), { insightId: price!.id, memberId: DEMO_OWNER_ID });
    expect(result.summary).toMatch(/par/i);
    const after = await handle.db.select().from(stockLevels).where(eq(stockLevels.itemId, "cod"));
    expect(after[0]!.par).toBeLessThan(before[0]!.par);
  });
});
