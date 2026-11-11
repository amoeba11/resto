import { createDb, DEMO_ORG_ID, forecasts, seedDemo, type DbHandle } from "@resto/db";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { rebuildForecasts } from "../src/forecast/baseline";

let handle: DbHandle;
const today = new Date("2026-03-13T12:00:00Z");

beforeAll(async () => {
  handle = await createDb();
  await handle.migrate();
  await seedDemo(handle.db, { today });
});

afterAll(async () => {
  await handle.close();
});

const ctx = () => ({ db: handle.db, orgId: DEMO_ORG_ID, now: () => today });

describe("moving-average forecast", () => {
  it("writes a weekday baseline and is safe to run again", async () => {
    const rows = await handle.db.select().from(forecasts).where(eq(forecasts.orgId, DEMO_ORG_ID));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.source === "baseline")).toBe(true);

    const milk = rows.filter((row) => row.outletId === "roadhouse" && row.itemId === "whole-milk");
    const friday = milk.find((row) => row.date === "2026-03-13");
    const monday = milk.find((row) => row.date === "2026-03-16");
    expect(friday!.qty).toBeGreaterThan(monday!.qty);

    const berries = rows.find((row) => row.itemId === "strawberries" && row.date === "2026-03-13");
    expect(berries?.qty).toBe(0);

    const before = rows.length;
    expect(await rebuildForecasts(ctx())).toBe(before);
    const again = await handle.db
      .select()
      .from(forecasts)
      .where(and(eq(forecasts.itemId, "whole-milk"), eq(forecasts.date, "2026-03-13")));
    expect(again.find((row) => row.outletId === "roadhouse")?.qty).toBe(friday!.qty);
  });
});
