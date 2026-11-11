/**
 * The P0 demo path end to end (spec 3, level 2): 5.1 calculate need → 5.2 draft → within limits?
 * → owner approval → 5.3 send → 5.4 track → 5.5 delivery check → 5.6 match → 5.7 post bill
 * or 5.8 credit request. Runs on an in-memory database with mock messaging and accounting.
 */
import {
  agentLimits,
  createDb,
  DEMO_MANAGER_ID,
  DEMO_ORG_ID,
  DEMO_OWNER_ID,
  seedDemo,
  stockLevels,
  type DbHandle,
} from "@resto/db";
import { MockAccounting, MockMessenger } from "@resto/integrations";
import { orderReference, type SupplierReply } from "@resto/shared";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  auditTrail,
  calculateNeed,
  checkInDelivery,
  decideApproval,
  draftCreditRequest,
  draftOrders,
  getInvoice,
  getOrder,
  ingestInvoice,
  listApprovals,
  matchInvoice,
  postBill,
  recordSupplierReply,
  reviewOrder,
  sendCreditRequest,
  sendOrder,
  undoApproval,
  type DraftResult,
  type ServiceContext,
} from "../src";

let handle: DbHandle;
let ctx: ServiceContext;
let clock = new Date("2026-03-13T08:00:00Z"); // a Friday
const messenger = new MockMessenger();
const accounting = new MockAccounting();
const minutes = (n: number) => (clock = new Date(clock.getTime() + n * 60_000));

let drafts: DraftResult[];
const draftFor = (supplierId: string) => drafts.find((d) => d.supplierId === supplierId)!;

beforeAll(async () => {
  handle = await createDb();
  await handle.migrate();
  await seedDemo(handle.db, { today: clock });
  ctx = { db: handle.db, orgId: DEMO_ORG_ID, now: () => clock };
});

afterAll(async () => {
  await handle.close();
});

describe("5.1 calculate need", () => {
  it("works out quantities from stock, forecast and par, rounded to cases", async () => {
    const need = await calculateNeed(ctx, { outletId: "roadhouse" });
    const milk = need.find((l) => l.itemId === "whole-milk")!;
    // Friday's moving average sits under par (20). 8 on hand, same-day delivery → order 12.
    expect(milk).toMatchObject({
      supplierId: "coastal-dairy",
      deliveryDate: "2026-03-13",
      qty: 12,
    });
    expect(milk.explanation).toMatchObject({
      onHand: 8,
      target: 20,
      forecastSource: "forecast",
    });
    expect(milk.explanation.forecast * 1.1).toBeLessThan(20);
    const oat = need.find((l) => l.itemId === "oat-milk")!;
    expect(oat.qty % 6).toBe(0);
    // Brioche buns are over par today but two days of use before Baker & Co. can deliver.
    const croissants = need.find((l) => l.itemId === "brioche-buns")!;
    expect(croissants.explanation.usageBeforeDelivery).toBeGreaterThan(36);
  });
});

describe("5.2 draft and the limits check", () => {
  it("drafts one order per supplier", async () => {
    drafts = await draftOrders(ctx, { outletId: "roadhouse" });
    expect(drafts.map((d) => d.supplierId).sort()).toEqual([
      "baker-co",
      "bean-works",
      "coastal-dairy",
      "freshfields",
      "good-eggs",
      "northbank",
    ]);
    expect(draftFor("coastal-dairy").total).toBeLessThan(500);
    expect(draftFor("northbank").total).toBeGreaterThan(500);
  });

  it("sends in-limit orders from approved suppliers and asks the owner about the rest", async () => {
    expect((await reviewOrder(ctx, draftFor("coastal-dairy").poId)).decision).toBe("auto");
    expect((await reviewOrder(ctx, draftFor("baker-co").poId)).decision).toBe("auto");

    const eggs = await reviewOrder(ctx, draftFor("good-eggs").poId);
    expect(eggs.decision).toBe("needs_approval");
    expect(eggs.reasons.map((r) => r.code)).toEqual(["supplier_not_approved"]);

    const beans = await reviewOrder(ctx, draftFor("bean-works").poId);
    expect(beans.reasons.map((r) => r.code).sort()).toEqual([
      "below_supplier_minimum",
      "supplier_not_approved",
    ]);

    expect((await reviewOrder(ctx, draftFor("freshfields").poId)).decision).toBe("auto");
    const meat = await reviewOrder(ctx, draftFor("northbank").poId);
    expect(meat.reasons.map((r) => r.code)).toEqual(["over_spend_cap"]);
    expect(meat.reasons[0]!.message).toMatch(/over your \$500\.00 limit per order/);

    const pending = await listApprovals(ctx, { status: "pending" });
    expect(pending).toHaveLength(3);
  });

  it("does not duplicate drafts on a second run", async () => {
    const again = await draftOrders(ctx, { outletId: "roadhouse" });
    // In-limit orders are approved (on order); the rest are waiting on the owner.
    expect(again).toEqual([]);
  });
});

describe("Coastal Dairy: sent within limits, short and over-priced, credit requested", () => {
  it("5.3 sends the order on WhatsApp", async () => {
    const poId = draftFor("coastal-dairy").poId;
    const result = await sendOrder(ctx, poId, messenger);
    expect(result).toMatchObject({ sent: true, provider: "mock", reference: orderReference(poId) });
    const message = messenger.outbox.at(-1)!;
    expect(message).toMatchObject({ to: "+17345550188", channel: "whatsapp" });
    expect(message.body).toContain("Hi Marco, this is Resto");
    expect(message.body).toContain("12 gal Whole milk, 1 gal");
    expect((await sendOrder(ctx, poId, messenger)).sent).toBe(false); // never twice
  });

  it("5.4 applies the supplier's reply: short on milk, oat milk price up", async () => {
    const poId = draftFor("coastal-dairy").poId;
    minutes(6);
    const parsed: SupplierReply = {
      status: "partially_confirmed",
      eta: "10:45",
      lines: [
        { item: "whole milk", qty: 10, unitPrice: null, substitute: null },
        { item: "oat milk", qty: null, unitPrice: 3, substitute: null },
      ],
      allOtherLinesConfirmed: true,
      summary: "Confirmed, only 10 whole milk; oat milk now $3.00; driver at 10:45",
    };
    const reply = await recordSupplierReply(ctx, {
      supplierId: "coastal-dairy",
      body: "Confirmed. Only 10 whole milk today. Oat milk is $3.00 now. Driver arriving 10:45.",
      parsed,
      provider: "mock",
    });
    expect(reply).toMatchObject({ poId, status: "confirmed" });
    expect(reply.flags.map((f) => f.code).sort()).toEqual(["price_changed", "short_confirmed"]);
    expect(reply.approvalId).toBeDefined();

    const [priceApproval] = await listApprovals(ctx, { kind: "price_change" });
    expect(priceApproval!.reason).toContain("Oat milk, 32 oz is up 12.8%");
    expect(priceApproval!.reason).toContain("Meadow Co. sells Oat milk, 32 oz for $2.45");

    const order = await getOrder(ctx, poId);
    expect(order.eta).toBe("10:45");
    const milk = order.lines.find((l) => l.itemId === "whole-milk")!;
    const cream = order.lines.find((l) => l.itemId === "cream")!;
    expect(milk.qtyConfirmed).toBe(10);
    expect(cream.qtyConfirmed).toBe(cream.qtyOrdered);
    expect(milk.why).toMatch(/^Target 20 gal from your par level, which is above forecast use of/);
  });

  it("5.5 checks in the delivery and adds it to stock", async () => {
    const poId = draftFor("coastal-dairy").poId;
    minutes(150);
    await expect(
      checkInDelivery(ctx, {
        poId,
        memberId: DEMO_MANAGER_ID,
        checklist: { countedAgainstOrder: true, temperaturesOk: false },
      }),
    ).rejects.toThrow(/check temperatures/);

    const result = await checkInDelivery(ctx, {
      poId,
      memberId: DEMO_MANAGER_ID,
      checklist: { countedAgainstOrder: true, temperaturesOk: true },
    });
    expect(result.shortLines).toEqual([]);
    const [milk] = await handle.db
      .select()
      .from(stockLevels)
      .where(and(eq(stockLevels.outletId, "roadhouse"), eq(stockLevels.itemId, "whole-milk")));
    expect(milk!.onHand).toBe(8 + 10);
  });

  it("5.6 matches the invoice and finds what was over-billed", async () => {
    const poId = draftFor("coastal-dairy").poId;
    const order = await getOrder(ctx, poId);
    const qty = (itemId: string) => order.lines.find((l) => l.itemId === itemId)!.qtyOrdered;
    const invoice = await ingestInvoice(ctx, {
      source: "photo",
      extractor: "test",
      extraction: {
        supplierName: "Coastal Dairy Co",
        number: "CD-1048",
        date: "2026-03-13",
        poReference: orderReference(poId),
        lines: [
          { description: "Whole Milk 1gal", qty: 12, unitPrice: 3.4, amount: 40.8 },
          {
            description: "Oat Milk 32oz",
            qty: qty("oat-milk"),
            unitPrice: 3,
            amount: qty("oat-milk") * 3,
          },
          {
            description: "Heavy Cream qt",
            qty: qty("cream"),
            unitPrice: 4.2,
            amount: qty("cream") * 4.2,
          },
          {
            description: "Butter salted lb",
            qty: qty("butter"),
            unitPrice: 3.8,
            amount: qty("butter") * 3.8,
          },
        ],
        total: 40.8 + qty("oat-milk") * 3 + qty("cream") * 4.2 + qty("butter") * 3.8,
      },
    });
    expect(invoice.poId).toBe(poId);
    expect(invoice.supplierId).toBe("coastal-dairy");

    const match = await matchInvoice(ctx, invoice.id);
    expect(match.result).toBe("mismatch");
    if (match.result !== "mismatch") return;
    const oatCredit = Math.round(qty("oat-milk") * 0.34 * 100) / 100;
    expect(match.discrepancies.map((d) => [d.code, d.creditDue])).toEqual([
      ["qty_over_delivered", 6.8],
      ["price_over", oatCredit],
    ]);
    expect(match.creditAmount).toBe(Math.round((6.8 + oatCredit) * 100) / 100);
  });

  it("5.8 never posts a mismatch; drafts a credit request the owner must approve", async () => {
    const [invoice] = (await getOrder(ctx, draftFor("coastal-dairy").poId)).invoices;
    await expect(postBill(ctx, invoice!.id, accounting)).rejects.toThrow(/Only matched invoices/);
    expect(accounting.bills).toHaveLength(0);

    const { approvalId } = await draftCreditRequest(ctx, invoice!.id);
    expect((await draftCreditRequest(ctx, invoice!.id)).approvalId).toBe(approvalId);

    // Ana manages Deli; credit requests are owner-only anyway.
    await expect(
      decideApproval(ctx, { approvalId, decision: "approve", memberId: DEMO_MANAGER_ID }),
    ).rejects.toThrow(/can't decide/);

    await decideApproval(ctx, { approvalId, decision: "approve", memberId: DEMO_OWNER_ID });
    expect(await sendCreditRequest(ctx, invoice!.id, messenger)).toMatchObject({
      sent: false,
      reason: "undo_window_open",
    });

    minutes(5);
    const sent = await sendCreditRequest(ctx, invoice!.id, messenger);
    expect(sent.sent).toBe(true);
    const message = messenger.outbox.at(-1)!.body;
    expect(message).toContain("invoice CD-1048");
    expect(message).toContain("Billed 12 gal Whole milk, 1 gal, 10 gal delivered ($6.80)");

    const detail = await getInvoice(ctx, invoice!.id);
    expect(detail.status).toBe("credit_requested");
    expect(detail.creditRequest?.status).toBe("approved");
  });

  it("leaves a full audit trail on the order", async () => {
    const trail = await auditTrail(ctx, {
      type: "purchase_order",
      id: draftFor("coastal-dairy").poId,
    });
    expect(trail.map((t) => t.action)).toEqual([
      "po.drafted",
      "po.approved_within_limits",
      "po.sent",
      "po.reply_received",
      "delivery.checked",
    ]);
  });
});

describe("Good Eggs: owner edits, undoes, approves; invoice matches and posts", () => {
  it("holds an approved order until the undo window closes, and undo really stops it", async () => {
    const poId = draftFor("good-eggs").poId;
    const [approval] = await listApprovals(ctx, {
      status: "pending",
      kind: "purchase_order",
      outletId: "roadhouse",
    }).then((rows) => rows.filter((r) => r.subjectId === poId));
    const order = await getOrder(ctx, poId);
    const eggs = order.lines.find((l) => l.itemId === "eggs")!;

    const edited = await decideApproval(ctx, {
      approvalId: approval!.id,
      decision: "edit",
      memberId: DEMO_OWNER_ID,
      edits: { lines: [{ poLineId: eggs.id, qty: eggs.qtyOrdered - 1 }] },
    });
    expect(edited.status).toBe("edited");
    expect((await sendOrder(ctx, poId, messenger)).sent).toBe(false);

    minutes(2);
    await undoApproval(ctx, { approvalId: approval!.id, memberId: DEMO_OWNER_ID });
    const reverted = await getOrder(ctx, poId);
    expect(reverted.status).toBe("drafted");
    expect(reverted.lines.find((l) => l.itemId === "eggs")!.qtyOrdered).toBe(eggs.qtyOrdered);
    expect((await sendOrder(ctx, poId, messenger)).sent).toBe(false);

    await decideApproval(ctx, {
      approvalId: approval!.id,
      decision: "approve",
      memberId: DEMO_OWNER_ID,
    });
    minutes(5);
    await expect(
      undoApproval(ctx, { approvalId: approval!.id, memberId: DEMO_OWNER_ID }),
    ).rejects.toThrow(/undo window has closed/);
    expect((await sendOrder(ctx, poId, messenger)).sent).toBe(true);
  });

  it("posts the bill when order, delivery and invoice agree", async () => {
    const poId = draftFor("good-eggs").poId;
    await recordSupplierReply(ctx, {
      supplierId: "good-eggs",
      body: `All good for ${orderReference(poId)}, see you tomorrow`,
      parsed: {
        status: "confirmed",
        eta: "tomorrow 7am",
        lines: [],
        allOtherLinesConfirmed: true,
        summary: "Confirmed",
      },
      provider: "mock",
    });
    await checkInDelivery(ctx, {
      poId,
      memberId: DEMO_OWNER_ID,
      checklist: { countedAgainstOrder: true, temperaturesOk: true },
    });
    const order = await getOrder(ctx, poId);
    const invoice = await ingestInvoice(ctx, {
      source: "email",
      extractor: "test",
      extraction: {
        supplierName: "Good Eggs",
        number: "GE-3110",
        date: "2026-03-14",
        poReference: null,
        lines: order.lines.map((l) => ({
          description: l.description,
          qty: l.qtyOrdered,
          unitPrice: l.unitPrice,
          amount: Math.round(l.qtyOrdered * l.unitPrice * 100) / 100,
        })),
        total: order.total,
      },
    });
    expect(invoice.poId).toBe(poId);
    expect((await matchInvoice(ctx, invoice.id)).result).toBe("matched");
    expect(await postBill(ctx, invoice.id, accounting)).toEqual({
      posted: true,
      externalId: "mock_bill_1",
    });
    expect(accounting.bills[0]).toMatchObject({
      supplierName: "Good Eggs",
      invoiceNumber: "GE-3110",
      total: order.total,
    });
  });
});

describe("hard limits at send time", () => {
  it("re-checks agent-approved orders against the limits as they are now", async () => {
    const poId = draftFor("baker-co").poId;
    await handle.db
      .update(agentLimits)
      .set({ spendCapPerOrder: 50 })
      .where(eq(agentLimits.id, "lim_ordering_all"));
    const result = await sendOrder(ctx, poId, messenger);
    expect(result).toMatchObject({ sent: false, reason: "limits_changed" });
    expect((await getOrder(ctx, poId)).status).toBe("drafted");
    expect(result.sent === false && result.approvalId).toBeTruthy();
  });

  it("reports why a draft isn't going out: waiting on the owner, or skipped", async () => {
    const poId = draftFor("bean-works").poId;
    expect(await sendOrder(ctx, poId, messenger)).toMatchObject({
      sent: false,
      reason: "awaiting_approval",
    });
    const [beans] = (
      await listApprovals(ctx, { status: "pending", kind: "purchase_order" })
    ).filter((a) => a.subjectId === poId);
    await decideApproval(ctx, { approvalId: beans!.id, decision: "skip", memberId: DEMO_OWNER_ID });
    expect(await sendOrder(ctx, poId, messenger)).toMatchObject({ sent: false, reason: "skipped" });
    await undoApproval(ctx, { approvalId: beans!.id, memberId: DEMO_OWNER_ID });
  });

  it("only lets managers approve orders for their own outlet", async () => {
    const [beans] = (
      await listApprovals(ctx, { status: "pending", kind: "purchase_order" })
    ).filter((a) => a.subjectId === draftFor("bean-works").poId);
    await expect(
      decideApproval(ctx, {
        approvalId: beans!.id,
        decision: "approve",
        memberId: DEMO_MANAGER_ID,
      }),
    ).rejects.toThrow(/can't decide/);
  });
});
