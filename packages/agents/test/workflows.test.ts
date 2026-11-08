/**
 * The Ordering agent's workflows, run in-process with InlineStep: owner decisions, supplier
 * replies and timeouts are simulated through the step's waits, exactly where Inngest would pause.
 */
import {
  createDb,
  DEMO_MANAGER_ID,
  DEMO_ORG_ID,
  DEMO_OWNER_ID,
  seedDemo,
  type DbHandle,
} from "@resto/db";
import {
  checkInDelivery,
  decideApproval,
  getInvoice,
  getOrder,
  ingestInvoice,
  type ServiceContext,
} from "@resto/domain";
import { MockAccounting, MockMessenger } from "@resto/integrations";
import { orderReference } from "@resto/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  EVENTS,
  extractInvoice,
  InlineStep,
  invoiceHandler,
  orderingRunHandler,
  orderLifecycleHandler,
  supplierMessageHandler,
  type AgentDeps,
} from "../src";

let handle: DbHandle;
let deps: AgentDeps;
let ctx: ServiceContext;
const clock = { now: new Date("2026-03-13T08:00:00Z") };
const messenger = new MockMessenger();
const accounting = new MockAccounting();
let drafted: { orgId: string; poId: string }[] = [];

const supplierOf = async (poId: string) => (await getOrder(ctx, poId)).supplierId;
const poFor = async (supplierId: string) => {
  for (const d of drafted) if ((await supplierOf(d.poId)) === supplierId) return d.poId;
  throw new Error(`no order for ${supplierId}`);
};

/** The owner taps Approve in the app, which emits the approval.decided event. */
const ownerApproves = async (opts: { if?: string }) => {
  const approvalId = opts.if?.match(/"(apr_[a-z0-9]+)"/)?.[1];
  if (!approvalId) return null;
  await decideApproval(ctx, { approvalId, decision: "approve", memberId: DEMO_OWNER_ID });
  return { data: { approvalId } };
};

beforeAll(async () => {
  handle = await createDb();
  await handle.migrate();
  await seedDemo(handle.db, { today: clock.now });
  deps = {
    db: async () => handle.db,
    messenger: () => messenger,
    accounting: () => accounting,
    claude: () => null,
    now: () => clock.now,
  };
  ctx = { db: handle.db, orgId: DEMO_ORG_ID, now: () => clock.now };
});

afterAll(async () => {
  await handle.close();
});

describe("daily run", () => {
  it("drafts every outlet's orders and announces each one", async () => {
    const step = new InlineStep({ clock });
    const result = await orderingRunHandler(
      deps,
      { orgId: DEMO_ORG_ID, outletId: "riverside" },
      step,
    );
    expect(result.drafted).toBe(4);
    expect(step.sent.every((e) => e.name === EVENTS.orderDrafted)).toBe(true);
    drafted = step.sent.map((e) => e.data as { orgId: string; poId: string });
  });
});

describe("order lifecycle", () => {
  it("sends an in-limit order straight away and reads the supplier's reply with the fallback reader", async () => {
    const poId = await poFor("coastal-dairy");
    const step = new InlineStep({
      clock,
      answer: async (id) => {
        if (id !== "wait-for-confirmation") return null;
        // Marco replies on WhatsApp; the webhook emits supplier.message.received.
        const inbound = new InlineStep({ clock });
        await supplierMessageHandler(
          deps,
          {
            orgId: DEMO_ORG_ID,
            from: "whatsapp:+14155550188",
            body: "Confirmed. We only have 13 whole milk today. Rest is all good. Driver arriving 10:45.",
            channel: "whatsapp",
            provider: "mock",
          },
          inbound,
        );
        return inbound.sent[0] ?? null;
      },
    });
    const result = await orderLifecycleHandler(deps, { orgId: DEMO_ORG_ID, poId }, step);
    expect(result.outcome).toBe("sent");
    expect(step.log).not.toContain("wait wait-for-owner-0");

    const order = await getOrder(ctx, poId);
    expect(order.status).toBe("confirmed");
    expect(order.eta).toBe("10:45");
    expect(order.lines.find((l) => l.itemId === "whole-milk")!.qtyConfirmed).toBe(13);
    expect(order.messages.map((m) => m.direction)).toEqual(["out", "in"]);
    expect(order.messages[1]!.parsed).toMatchObject({ status: "partially_confirmed" });
  });

  it("waits for the owner, holds through the undo window, then chases and flags a silent supplier", async () => {
    const poId = await poFor("good-eggs");
    const approvedAt = { at: new Date(0) };
    const step = new InlineStep({
      clock,
      answer: async (id, opts) => {
        if (id.startsWith("wait-for-owner")) {
          approvedAt.at = clock.now;
          return ownerApproves(opts);
        }
        return null; // Good Eggs never replies
      },
    });
    const result = await orderLifecycleHandler(deps, { orgId: DEMO_ORG_ID, poId }, step);
    expect(result.outcome).toBe("unconfirmed");
    expect(step.log).toEqual(
      expect.arrayContaining([
        "wait wait-for-owner-0",
        "sleep undo-window-0",
        "run send-1",
        "run follow-up",
        "run flag-unconfirmed",
      ]),
    );
    // Sent only once the five-minute undo window had passed.
    const order = await getOrder(ctx, poId);
    expect(order.sentAt!.getTime() - approvedAt.at.getTime()).toBeGreaterThanOrEqual(5 * 60_000);
    expect(order.flags.map((f) => f.code)).toContain("missed_confirmation");
    expect(order.messages.filter((m) => m.direction === "out").map((m) => m.body)).toEqual([
      expect.stringContaining(`Order ${orderReference(poId)}`),
      expect.stringContaining("just checking you got order"),
    ]);
  });

  it("stops when the owner skips", async () => {
    const poId = await poFor("bean-works");
    const step = new InlineStep({
      clock,
      answer: async (_id, opts) => {
        const approvalId = opts.if?.match(/"(apr_[a-z0-9]+)"/)?.[1];
        await decideApproval(ctx, {
          approvalId: approvalId!,
          decision: "skip",
          memberId: DEMO_OWNER_ID,
        });
        return { data: { approvalId } };
      },
    });
    expect((await orderLifecycleHandler(deps, { orgId: DEMO_ORG_ID, poId }, step)).outcome).toBe(
      "skipped",
    );
    expect((await getOrder(ctx, poId)).status).toBe("drafted");
  });
});

describe("invoice", () => {
  it("waits for the delivery check, finds the over-billing and sends the credit request once approved", async () => {
    const poId = await poFor("coastal-dairy");
    const order = await getOrder(ctx, poId);
    const qty = (itemId: string) => order.lines.find((l) => l.itemId === itemId)!.qtyOrdered;

    // Forwarded by email before the delivery was checked in.
    const text = [
      "Coastal Dairy",
      "Invoice #CD-1048",
      `Ref: ${orderReference(poId)}`,
      `Whole milk 1 gal  ${qty("whole-milk")} x $3.40  $${(qty("whole-milk") * 3.4).toFixed(2)}`,
      `Oat milk 32 oz  ${qty("oat-milk")} x $2.66  $${(qty("oat-milk") * 2.66).toFixed(2)}`,
      `Heavy cream 1 qt  ${qty("cream")} x $4.20  $${(qty("cream") * 4.2).toFixed(2)}`,
      `Salted butter 1 lb  ${qty("butter")} x $3.80  $${(qty("butter") * 3.8).toFixed(2)}`,
    ].join("\n");
    const { extraction, extractor } = await extractInvoice({ kind: "text", text }, null);
    const invoice = await ingestInvoice(ctx, { extraction, extractor, source: "email" });
    expect(invoice.poId).toBe(poId);

    const step = new InlineStep({
      clock,
      answer: async (id, opts) => {
        if (id === "wait-for-delivery-check") {
          await checkInDelivery(ctx, {
            poId,
            memberId: DEMO_MANAGER_ID,
            checklist: { countedAgainstOrder: true, temperaturesOk: true },
          });
          return { data: { poId } };
        }
        return ownerApproves(opts);
      },
    });
    const result = await invoiceHandler(deps, { orgId: DEMO_ORG_ID, invoiceId: invoice.id }, step);
    expect(result.outcome).toBe("credit_requested");
    expect(step.log).toEqual(
      expect.arrayContaining(["wait wait-for-delivery-check", "sleep credit-undo-window-0"]),
    );

    const detail = await getInvoice(ctx, invoice.id);
    expect(detail.status).toBe("credit_requested");
    expect(detail.match!.discrepancies.map((d) => d.code)).toEqual(["qty_over_delivered"]);
    expect(accounting.bills).toHaveLength(0);
    expect(messenger.outbox.at(-1)!.body).toContain("Could you send a credit note for $6.80?");
  });
});
