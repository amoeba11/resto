import { createDb, DEMO_ORG_ID, seedDemo, type DbHandle } from "@resto/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { supplierDirectory, supplierProfile } from "../src";

let handle: DbHandle;

beforeAll(async () => {
  handle = await createDb();
  await handle.migrate();
  await seedDemo(handle.db, { today: new Date("2026-03-13T12:00:00Z") });
});

afterAll(async () => {
  await handle.close();
});

const ctx = () => ({ db: handle.db, orgId: DEMO_ORG_ID });

describe("supplier directory", () => {
  it("shows Northbank's cod price rise and no reliability until a delivery is checked", async () => {
    const rows = await supplierDirectory(ctx());
    const northbank = rows.find((row) => row.id === "northbank");
    expect(northbank?.trend).toEqual([9.4, 10.45, 11.5]);
    expect(northbank?.reliability).toBeNull();
    expect(northbank?.lead).toBe("1 day");
    const coastal = rows.find((row) => row.id === "coastal-dairy");
    expect(coastal?.lead).toBe("Same day");
    const profile = await supplierProfile(ctx(), "northbank");
    expect(profile.priceNote).toMatch(/up/);
    expect(profile.messages).toEqual([]);
  });
});
