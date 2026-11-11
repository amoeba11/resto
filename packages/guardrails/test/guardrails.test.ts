import { describe, expect, it } from "vitest";
import {
  checkConfirmedPrices,
  checkPurchaseOrder,
  NO_AUTONOMY,
  priceRisePct,
  resolveLimits,
  sendGate,
  type OrderForCheck,
  type OrderingLimits,
} from "../src";

const limits: OrderingLimits = {
  enabled: true,
  spendCapPerOrder: 500,
  weeklySpendCap: null,
  priceRiseThresholdPct: 5,
  approvedSupplierIds: ["coastal-dairy"],
};

const order = (overrides: Partial<OrderForCheck> = {}): OrderForCheck => ({
  supplierId: "coastal-dairy",
  supplierName: "Coastal Dairy",
  total: 180.5,
  minOrderValue: 75,
  lines: [{ description: "Oat milk", unitPrice: 2.66, lastPaidPrice: 2.66 }],
  ...overrides,
});

const codes = (o: OrderForCheck, l = limits) => checkPurchaseOrder(o, l).reasons.map((r) => r.code);

describe("checkPurchaseOrder", () => {
  it("lets an in-limit order from an approved supplier go out on its own", () => {
    expect(checkPurchaseOrder(order(), limits)).toEqual({ decision: "auto", reasons: [] });
  });

  it("asks the owner for an unapproved supplier", () => {
    expect(codes(order({ supplierId: "good-eggs", supplierName: "Good Eggs" }))).toEqual([
      "supplier_not_approved",
    ]);
  });

  it("asks the owner above the spend cap, but not at it", () => {
    expect(codes(order({ total: 500 }))).toEqual([]);
    const verdict = checkPurchaseOrder(order({ total: 500.01 }), limits);
    expect(verdict.decision).toBe("needs_approval");
    expect(verdict.reasons[0]!.message).toBe("$500.01 is over your $500.00 limit per order");
  });

  it("flags a price rise over the threshold only", () => {
    expect(
      codes(order({ lines: [{ description: "Oat milk", unitPrice: 2.79, lastPaidPrice: 2.66 }] })),
    ).toEqual([]);
    const verdict = checkPurchaseOrder(
      order({ lines: [{ description: "Oat milk", unitPrice: 3, lastPaidPrice: 2.66 }] }),
      limits,
    );
    expect(verdict.reasons).toEqual([
      { code: "price_rise", message: "Oat milk is up 12.8% ($2.66 → $3.00), above your 5% limit" },
    ]);
  });

  it("holds orders under the supplier minimum", () => {
    expect(codes(order({ total: 40 }))).toEqual(["below_supplier_minimum"]);
  });

  it("checks the weekly cap when one is set", () => {
    expect(codes(order({ weekSpendSoFar: 900 }), { ...limits, weeklySpendCap: 1000 })).toEqual([
      "over_weekly_cap",
    ]);
  });

  it("needs the owner for everything when the agent is paused or no limits exist", () => {
    expect(codes(order(), { ...limits, enabled: false })).toEqual(["agent_disabled"]);
    expect(checkPurchaseOrder(order(), NO_AUTONOMY).decision).toBe("needs_approval");
  });

  it("refuses empty orders", () => {
    expect(codes(order({ total: 0, lines: [] }))).toContain("empty_order");
  });
});

describe("resolveLimits", () => {
  it("lets an outlet row override the organisation row", () => {
    const resolved = resolveLimits(
      [
        { outletId: null, enabled: true, spendCapPerOrder: 500, approvedSupplierIds: ["a"] },
        { outletId: "airport", spendCapPerOrder: 800 },
      ],
      "airport",
    );
    expect(resolved).toMatchObject({
      enabled: true,
      spendCapPerOrder: 800,
      approvedSupplierIds: ["a"],
    });
  });

  it("falls back to no autonomy", () => {
    expect(resolveLimits([], "airport")).toEqual(NO_AUTONOMY);
  });
});

describe("checkConfirmedPrices", () => {
  it("reports quoted prices above the threshold", () => {
    const reasons = checkConfirmedPrices(
      [
        { description: "Whole milk", agreedPrice: 3.4, quotedPrice: 3.4 },
        { description: "Oat milk", agreedPrice: 2.66, quotedPrice: 3 },
      ],
      5,
    );
    expect(reasons).toHaveLength(1);
    expect(priceRisePct(2.66, 3)).toBe(12.8);
  });
});

describe("sendGate", () => {
  const now = new Date("2026-03-14T09:00:00Z");

  it("sends auto-approved orders straight away", () => {
    expect(sendGate({ autoApproved: true }, now)).toEqual({ allowed: true });
  });

  it("holds owner-approved items until the undo window closes", () => {
    const undoUntil = new Date("2026-03-14T09:05:00Z");
    expect(
      sendGate({ autoApproved: false, approval: { status: "approved", undoUntil } }, now),
    ).toEqual({
      allowed: false,
      reason: "undo_window_open",
      retryAt: undoUntil,
    });
    expect(
      sendGate({ autoApproved: false, approval: { status: "edited", undoUntil } }, undoUntil),
    ).toEqual({
      allowed: true,
    });
  });

  it("never sends pending or skipped items", () => {
    expect(
      sendGate({ autoApproved: true, approval: { status: "pending", undoUntil: null } }, now)
        .allowed,
    ).toBe(false);
    expect(
      sendGate({ autoApproved: false, approval: { status: "skipped", undoUntil: null } }, now)
        .allowed,
    ).toBe(false);
    expect(sendGate({ autoApproved: false }, now).allowed).toBe(false);
  });
});

describe("promotion recipients", () => {
  it("requires opt-in, a frequency cap, quiet hours, and skips weekly buyers", async () => {
    const { inQuietHours, screenRecipient } = await import("../src");
    const base = { optedIn: true, sendsThisWeek: 0, weeklyBuyer: false, quietHours: false, messageCapPerWeek: 1 };
    expect(screenRecipient(base)).toEqual({ ok: true });
    expect(screenRecipient({ ...base, optedIn: false }).ok).toBe(false);
    expect(screenRecipient({ ...base, sendsThisWeek: 1 }).ok).toBe(false);
    expect(screenRecipient({ ...base, weeklyBuyer: true }).ok).toBe(false);
    expect(screenRecipient({ ...base, quietHours: true }).ok).toBe(false);
    const night = new Date("2026-03-13T02:00:00Z");
    const morning = new Date("2026-03-13T16:00:00Z");
    expect(inQuietHours(night)).toBe(true);
    expect(inQuietHours(morning)).toBe(false);
  });
});
