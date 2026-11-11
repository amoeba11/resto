/**
 * Hard limits for agents, enforced in code rather than in prompts (spec: Security and trust).
 *
 * These are pure functions. The domain layer calls them before an agent acts, and the send
 * step calls `sendGate` again right before anything leaves Resto, so a bug elsewhere cannot
 * push an order or a credit request past the owner.
 */

export type OrderingLimits = {
  enabled: boolean;
  /** Orders above this total need the owner. Null means every order needs the owner. */
  spendCapPerOrder: number | null;
  /** Optional cap on the outlet's agent-placed spend per week. */
  weeklySpendCap: number | null;
  /** A unit price rise above this percentage needs the owner. Null means any rise does. */
  priceRiseThresholdPct: number | null;
  approvedSupplierIds: string[];
};

/** With no limits set, the agent drafts but never sends on its own. */
export const NO_AUTONOMY: OrderingLimits = {
  enabled: true,
  spendCapPerOrder: null,
  weeklySpendCap: null,
  priceRiseThresholdPct: null,
  approvedSupplierIds: [],
};

export type LimitsRow = Partial<OrderingLimits> & { outletId: string | null };

/** Merges the organisation-wide row (outletId null) with an outlet-specific override. */
export function resolveLimits(rows: LimitsRow[], outletId: string): OrderingLimits {
  const base = rows.find((r) => r.outletId === null);
  const outlet = rows.find((r) => r.outletId === outletId);
  if (!base && !outlet) return NO_AUTONOMY;
  const pick = <K extends keyof OrderingLimits>(key: K): OrderingLimits[K] => {
    const fromOutlet = outlet?.[key];
    if (fromOutlet !== undefined && fromOutlet !== null) return fromOutlet as OrderingLimits[K];
    const fromBase = base?.[key];
    if (fromBase !== undefined && fromBase !== null) return fromBase as OrderingLimits[K];
    return NO_AUTONOMY[key];
  };
  return {
    enabled: pick("enabled"),
    spendCapPerOrder: pick("spendCapPerOrder"),
    weeklySpendCap: pick("weeklySpendCap"),
    priceRiseThresholdPct: pick("priceRiseThresholdPct"),
    approvedSupplierIds: pick("approvedSupplierIds"),
  };
}

export type GuardrailCode =
  | "agent_disabled"
  | "empty_order"
  | "supplier_not_approved"
  | "over_spend_cap"
  | "over_weekly_cap"
  | "price_rise"
  | "below_supplier_minimum";

export type GuardrailReason = { code: GuardrailCode; message: string };

export type GuardrailVerdict = {
  decision: "auto" | "needs_approval";
  reasons: GuardrailReason[];
};

export type OrderForCheck = {
  supplierId: string;
  supplierName: string;
  total: number;
  minOrderValue: number;
  lines: { description: string; unitPrice: number; lastPaidPrice?: number | null }[];
  /** Agent-placed spend at this outlet so far this week, excluding this order. */
  weekSpendSoFar?: number;
};

const cents = (n: number) => Math.round(n * 100) / 100;
const usd = (n: number) =>
  `$${cents(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function priceRisePct(previous: number, current: number): number {
  if (previous <= 0) return 0;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

function priceRiseReasons(
  lines: { description: string; before: number; after: number }[],
  thresholdPct: number | null,
): GuardrailReason[] {
  return lines.flatMap((line) => {
    if (cents(line.after) <= cents(line.before)) return [];
    const pct = priceRisePct(line.before, line.after);
    if (thresholdPct !== null && pct <= thresholdPct) return [];
    return [
      {
        code: "price_rise" as const,
        message: `${line.description} is up ${pct}% (${usd(line.before)} → ${usd(line.after)})${
          thresholdPct !== null ? `, above your ${thresholdPct}% limit` : ""
        }`,
      },
    ];
  });
}

/** Decides whether the Ordering agent may send a drafted order on its own (spec 5.2 → 5.3). */
export function checkPurchaseOrder(order: OrderForCheck, limits: OrderingLimits): GuardrailVerdict {
  const reasons: GuardrailReason[] = [];
  const total = cents(order.total);

  if (!limits.enabled) {
    reasons.push({
      code: "agent_disabled",
      message: "The Ordering agent is paused, so every order needs you",
    });
  }
  if (order.lines.length === 0 || total <= 0) {
    reasons.push({ code: "empty_order", message: "The order has no lines" });
  }
  if (!limits.approvedSupplierIds.includes(order.supplierId)) {
    reasons.push({
      code: "supplier_not_approved",
      message: `${order.supplierName} is not on your approved supplier list`,
    });
  }
  if (limits.spendCapPerOrder === null) {
    reasons.push({
      code: "over_spend_cap",
      message: "No spend limit is set, so every order needs you",
    });
  } else if (total > limits.spendCapPerOrder) {
    reasons.push({
      code: "over_spend_cap",
      message: `${usd(total)} is over your ${usd(limits.spendCapPerOrder)} limit per order`,
    });
  }
  if (limits.weeklySpendCap !== null) {
    const week = cents((order.weekSpendSoFar ?? 0) + total);
    if (week > limits.weeklySpendCap) {
      reasons.push({
        code: "over_weekly_cap",
        message: `This would bring the week to ${usd(week)}, over your ${usd(limits.weeklySpendCap)} weekly limit`,
      });
    }
  }
  if (order.minOrderValue > 0 && total > 0 && total < order.minOrderValue) {
    reasons.push({
      code: "below_supplier_minimum",
      message: `${usd(total)} is under ${order.supplierName}'s ${usd(order.minOrderValue)} minimum`,
    });
  }
  reasons.push(
    ...priceRiseReasons(
      order.lines
        .filter((l) => l.lastPaidPrice !== undefined && l.lastPaidPrice !== null)
        .map((l) => ({ description: l.description, before: l.lastPaidPrice!, after: l.unitPrice })),
      limits.priceRiseThresholdPct,
    ),
  );

  return { decision: reasons.length ? "needs_approval" : "auto", reasons };
}

/** Price rises a supplier quoted back when confirming an order (spec 5.4, "price changes go unnoticed"). */
export function checkConfirmedPrices(
  lines: { description: string; agreedPrice: number; quotedPrice: number }[],
  thresholdPct: number | null,
): GuardrailReason[] {
  return priceRiseReasons(
    lines.map((l) => ({ description: l.description, before: l.agreedPrice, after: l.quotedPrice })),
    thresholdPct,
  );
}

export type SendGateInput = {
  /** True when checkPurchaseOrder returned "auto" for exactly this order. */
  autoApproved: boolean;
  approval?: {
    status: "pending" | "approved" | "edited" | "skipped";
    undoUntil: Date | null;
  } | null;
};

export type SendGateResult =
  | { allowed: true }
  | {
      allowed: false;
      reason: "awaiting_approval" | "skipped" | "undo_window_open";
      retryAt?: Date;
    };

/**
 * The last check before anything leaves Resto. Owner-approved items wait until the undo
 * window closes, so "Undo" on an approval really does stop the message.
 */
export function sendGate(input: SendGateInput, now: Date = new Date()): SendGateResult {
  if (input.approval) {
    const { status, undoUntil } = input.approval;
    if (status === "pending") return { allowed: false, reason: "awaiting_approval" };
    if (status === "skipped") return { allowed: false, reason: "skipped" };
    if (undoUntil && undoUntil.getTime() > now.getTime()) {
      return { allowed: false, reason: "undo_window_open", retryAt: undoUntil };
    }
    return { allowed: true };
  }
  return input.autoApproved ? { allowed: true } : { allowed: false, reason: "awaiting_approval" };
}

export type RecipientCheck = {
  optedIn: boolean;
  sendsThisWeek: number;
  /** Bought in the last 7 days. Weekly buyers are left alone. */
  weeklyBuyer: boolean;
  /** True when the clock is inside quiet hours. */
  quietHours: boolean;
  messageCapPerWeek: number;
};

export type RecipientBlock = "not_opted_in" | "frequency_cap" | "weekly_buyer" | "quiet_hours";

/** Hard limits for a promotion send. Every failure is a reason in code, not a prompt. */
export function screenRecipient(input: RecipientCheck): { ok: true } | { ok: false; reason: RecipientBlock } {
  if (!input.optedIn) return { ok: false, reason: "not_opted_in" };
  if (input.sendsThisWeek >= input.messageCapPerWeek) return { ok: false, reason: "frequency_cap" };
  if (input.weeklyBuyer) return { ok: false, reason: "weekly_buyer" };
  if (input.quietHours) return { ok: false, reason: "quiet_hours" };
  return { ok: true };
}

/** 9pm–9am in the restaurant's zone. Default America/Detroit. */
export function inQuietHours(now: Date, timeZone = "America/Detroit"): boolean {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone }).format(now),
  );
  return hour >= 21 || hour < 9;
}
