import { approvals, createDb, DEMO_ORG_ID, DEMO_OWNER_ID, seedDemo, type DbHandle } from "@resto/db";
import { MockMessenger } from "@resto/integrations";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { decideApproval, detectInsights, draftCampaigns, customerHistory, saveInsights, sendCampaign } from "../src";

let handle: DbHandle;
let clock = new Date("2026-03-13T16:00:00Z");
const ctx = () => ({ db: handle.db, orgId: DEMO_ORG_ID, now: () => clock });

beforeAll(async () => {
  handle = await createDb();
  await handle.migrate();
  await seedDemo(handle.db, { today: new Date("2026-03-13T12:00:00Z") });
  await saveInsights(ctx(), await detectInsights(ctx()));
});

afterAll(async () => {
  await handle.close();
});

describe("promotions", () => {
  it("drafts a campaign for an expiring item and will not send it before approval", async () => {
    const drafts = await draftCampaigns(ctx());
    const berries = drafts.find((row) => row.name.toLowerCase().includes("strawberr"));
    expect(berries).toBeDefined();
    expect(berries!.audienceCount).toBeGreaterThan(0);
    expect(berries!.message).toContain("Strawberries");
    const messenger = new MockMessenger();
    await expect(sendCampaign(ctx(), berries!.id, messenger)).rejects.toThrow(/awaiting_approval/);
    expect(messenger.outbox).toHaveLength(0);
  });

  it("sends only after approval, and still blocks weekly buyers and people who are not opted in", async () => {
    const id = "cmp_ins_expiring_roadhouse_strawberries";
    const [pending] = await handle.db
      .select()
      .from(approvals)
      .where(and(eq(approvals.subjectId, id), eq(approvals.kind, "campaign")));
    const approval = await decideApproval(ctx(), {
      approvalId: pending!.id,
      decision: "approve",
      memberId: DEMO_OWNER_ID,
    });
    const messenger = new MockMessenger();
    await expect(sendCampaign(ctx(), id, messenger)).rejects.toThrow(/undo_window/);
    clock = new Date(approval.undoUntil!.getTime() + 1000);
    const result = await sendCampaign(ctx(), id, messenger);
    expect(result.sent).toBeGreaterThan(0);
    expect(result.blocked).toBeGreaterThan(0);
    expect(messenger.outbox.every((message) => message.channel === "whatsapp")).toBe(true);
  });

  it("ties Lena's history to a real pastrami check", async () => {
    const orders = await customerHistory(ctx(), "cus_lena");
    expect(orders.length).toBeGreaterThan(0);
    expect(orders.some((order) => order.dishes.includes("Pastrami on rye"))).toBe(true);
    expect(orders.every((order) => order.total > 0)).toBe(true);
  });
});
