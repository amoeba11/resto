/**
 * The Ordering agent's durable workflows for the order-to-invoice path (spec 3, level 2).
 *
 * Each workflow is a plain handler over a small `Step` interface. Inngest provides the real one
 * (durable sleeps, waits that survive restarts); tests and the demo script provide an in-process
 * one. Business rules live in @resto/domain; these handlers only sequence the steps and wait
 * for people and suppliers.
 */
import type { Db } from "@resto/db";
import {
  approvals,
  invoices,
  organisations,
  outlets,
  poLines,
  purchaseOrders,
  suppliers,
} from "@resto/db";
import {
  draftCreditRequest,
  draftOrders,
  emailThreadFor,
  findOrderForReply,
  findSupplierByAddress,
  flagOrder,
  latestApprovalFor,
  matchInvoice,
  orderForEmailThread,
  postBill,
  recordFollowUp,
  recordSupplierReply,
  reviewOrder,
  sendCreditRequest,
  sendOrder,
  sentEmailDetails,
  type EmailDetails,
  type ServiceContext,
} from "@resto/domain";
import type { GmailConfig } from "@resto/integrations";
import {
  orderReference,
  type AccountingSystem,
  type SupplierChannel,
  type SupplierMessenger,
} from "@resto/shared";
import { and, eq } from "drizzle-orm";
import type { ClaudeClient } from "../llm";
import { parseSupplierReply } from "../parse/supplier-reply";

export type AgentDeps = {
  db: () => Promise<Db>;
  /** The organisation's messenger: its connected Gmail for email, Twilio or the mock for chat. */
  messenger: (orgId: string) => SupplierMessenger;
  accounting: () => AccountingSystem;
  claude: () => ClaudeClient | null;
  now?: () => Date;
  /** Gmail settings; null (or unset) runs email on the mock. */
  gmail?: () => GmailConfig | null;
  /** Google API transport, replaced in tests. */
  fetch?: typeof fetch;
};

/** The parts of Inngest's step tools these workflows use. Results pass through JSON. */
export type Step = {
  run<T>(id: string, fn: () => Promise<T>): Promise<unknown>;
  waitForEvent(
    id: string,
    opts: { event: string; timeout: string; if?: string; match?: string },
  ): Promise<{ data: Record<string, unknown> } | null>;
  sleepUntil(id: string, until: Date | string): Promise<void>;
  sendEvent(
    id: string,
    events: { name: string; data: Record<string, unknown> }[],
  ): Promise<unknown>;
};

/** step.run returns JSON, so dates come back as strings. */
const run = async <T>(step: Step, id: string, fn: () => Promise<T>): Promise<T> =>
  (await step.run(id, fn)) as T;

export const EVENTS = {
  orderingRun: "resto/ordering.run",
  orderDrafted: "resto/po.drafted",
  approvalDecided: "resto/approval.decided",
  supplierMessage: "resto/supplier.message.received",
  replyRecorded: "resto/po.reply.recorded",
  deliveryChecked: "resto/delivery.checked",
  invoiceReceived: "resto/invoice.received",
  mailboxChanged: "resto/mailbox.changed",
} as const;

/** How long the agent waits before chasing an unconfirmed order, then before flagging it. */
export const CONFIRMATION_WAIT = { first: "2h", second: "4h" } as const;
const APPROVAL_WAIT = "3d";
const MAX_ROUNDS = 6;

async function contextFor(deps: AgentDeps, orgId: string): Promise<ServiceContext> {
  return { db: await deps.db(), orgId, now: deps.now };
}

async function approvalStatus(ctx: ServiceContext, approvalId: string) {
  const [row] = await ctx.db
    .select({ status: approvals.status })
    .from(approvals)
    .where(and(eq(approvals.orgId, ctx.orgId), eq(approvals.id, approvalId)));
  return row?.status ?? null;
}

/** Waits for the owner if the approval is still pending. Returns false if they never answered. */
async function waitForDecision(step: Step, ctx: ServiceContext, approvalId: string, round: number) {
  const status = await run(step, `approval-status-${round}`, () => approvalStatus(ctx, approvalId));
  if (status !== "pending") return true;
  const decided = await step.waitForEvent(`wait-for-owner-${round}`, {
    event: EVENTS.approvalDecided,
    timeout: APPROVAL_WAIT,
    if: `async.data.approvalId == "${approvalId}"`,
  });
  return decided !== null;
}

// ---------------------------------------------------------------------------
// Daily run: 5.1 and 5.2 for every outlet (or one, when asked)

export async function orderingRunHandler(
  deps: AgentDeps,
  data: { orgId?: string; outletId?: string },
  step: Step,
) {
  const db = await deps.db();
  const targets = await run(step, "list-outlets", async () => {
    const rows = await db
      .select({ orgId: outlets.orgId, outletId: outlets.id })
      .from(outlets)
      .innerJoin(organisations, eq(organisations.id, outlets.orgId));
    return rows.filter(
      (r) =>
        (!data.orgId || r.orgId === data.orgId) && (!data.outletId || r.outletId === data.outletId),
    );
  });
  const drafted: { orgId: string; poId: string }[] = [];
  for (const target of targets) {
    const results = await run(step, `draft-${target.outletId}`, async () =>
      draftOrders(await contextFor(deps, target.orgId), { outletId: target.outletId }),
    );
    drafted.push(...results.map((r) => ({ orgId: target.orgId, poId: r.poId })));
  }
  if (drafted.length) {
    await step.sendEvent(
      "orders-drafted",
      drafted.map((d) => ({ name: EVENTS.orderDrafted, data: d })),
    );
  }
  return { drafted: drafted.length };
}

// ---------------------------------------------------------------------------
// One order's life: within limits? → owner → 5.3 send → 5.4 wait for confirmation

export async function orderLifecycleHandler(
  deps: AgentDeps,
  data: { orgId: string; poId: string },
  step: Step,
) {
  const ctx = await contextFor(deps, data.orgId);
  const { poId } = data;

  const review = await run(step, "check-limits", async () => {
    // Safe to start on an order that has already been reviewed (e.g. by the API).
    const [order] = await ctx.db
      .select({ status: purchaseOrders.status })
      .from(purchaseOrders)
      .where(and(eq(purchaseOrders.orgId, ctx.orgId), eq(purchaseOrders.id, poId)));
    if (order && order.status !== "drafted") {
      const approval = await latestApprovalFor(
        ctx.db,
        ctx.orgId,
        { type: "purchase_order", id: poId },
        "purchase_order",
      );
      return approval
        ? { decision: "needs_approval" as const, approvalId: approval.id }
        : { decision: "auto" as const };
    }
    return reviewOrder(ctx, poId);
  });
  let approvalId = review.decision === "needs_approval" ? review.approvalId : null;
  let sent = false;

  for (let round = 0; round < MAX_ROUNDS && !sent; round++) {
    if (approvalId && !(await waitForDecision(step, ctx, approvalId, round))) {
      return { outcome: "no_decision" as const, approvalId };
    }
    const result = await run(step, `send-${round}`, () =>
      sendOrder(ctx, poId, deps.messenger(ctx.orgId)),
    );
    if (result.sent) {
      sent = true;
      break;
    }
    switch (result.reason) {
      case "already_sent":
        sent = true;
        break;
      case "skipped":
        return { outcome: "skipped" as const, approvalId };
      case "undo_window_open":
        await step.sleepUntil(`undo-window-${round}`, result.retryAt!);
        break;
      case "limits_changed":
        approvalId = result.approvalId ?? approvalId;
        break;
      case "awaiting_approval":
      case "not_approved":
        // Undone by the owner, or waiting on them: go round and wait for the next decision.
        if (!approvalId) return { outcome: "not_approved" as const };
        break;
    }
  }
  if (!sent) return { outcome: "gave_up" as const, approvalId };

  // 5.4: chase the supplier if they don't confirm.
  const confirmedEarly = await run(step, "already-confirmed", async () => {
    const [order] = await ctx.db
      .select({ status: purchaseOrders.status })
      .from(purchaseOrders)
      .where(eq(purchaseOrders.id, poId));
    return order?.status !== "sent";
  });
  if (confirmedEarly) return { outcome: "sent" as const };

  const reply = await step.waitForEvent("wait-for-confirmation", {
    event: EVENTS.replyRecorded,
    timeout: CONFIRMATION_WAIT.first,
    match: "data.poId",
  });
  if (reply) return { outcome: "sent" as const };

  await run(step, "follow-up", () => sendFollowUp(deps, ctx, poId));
  const late = await step.waitForEvent("wait-for-confirmation-again", {
    event: EVENTS.replyRecorded,
    timeout: CONFIRMATION_WAIT.second,
    match: "data.poId",
  });
  if (!late) {
    await run(step, "flag-unconfirmed", () =>
      flagOrder(ctx, poId, {
        code: "missed_confirmation",
        message: "The supplier hasn't confirmed this order, even after a follow-up",
      }),
    );
    return { outcome: "unconfirmed" as const };
  }
  return { outcome: "sent" as const };
}

/**
 * The no-wait part of the order lifecycle: check limits and send if allowed. Used in-process when
 * Inngest isn't running; owner approvals then go out via "Send now" once the undo window passes.
 */
export async function reviewAndSendNow(deps: AgentDeps, data: { orgId: string; poId: string }) {
  const ctx = await contextFor(deps, data.orgId);
  const [order] = await ctx.db
    .select({ status: purchaseOrders.status })
    .from(purchaseOrders)
    .where(eq(purchaseOrders.id, data.poId));
  const review = order?.status === "drafted" ? await reviewOrder(ctx, data.poId) : null;
  if (review?.decision === "needs_approval")
    return { outcome: "awaiting_approval" as const, approvalId: review.approvalId };
  const sent = await sendOrder(ctx, data.poId, deps.messenger(ctx.orgId));
  return sent.sent ? { outcome: "sent" as const } : { outcome: sent.reason };
}

async function sendFollowUp(deps: AgentDeps, ctx: ServiceContext, poId: string) {
  const [row] = await ctx.db
    .select({ order: purchaseOrders, supplier: suppliers })
    .from(purchaseOrders)
    .innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId))
    .where(eq(purchaseOrders.id, poId));
  if (!row || row.order.status !== "sent") return { sent: false };
  const { supplier, order } = row;
  const body = `${supplier.contactName ? `Hi ${supplier.contactName}` : "Hi"}, just checking you got order ${orderReference(
    poId,
  )} for ${order.deliveryDate}. Could you confirm quantities and delivery time? Thanks!`;
  const channel = order.channel ?? supplier.preferredChannel;
  const to = channel === "email" ? supplier.email : (supplier.whatsapp ?? supplier.phone);
  if (!to) return { sent: false };
  const thread = channel === "email" ? await emailThreadFor(ctx, poId) : null;
  const subject =
    channel === "email" ? (thread?.subject ?? `Order ${orderReference(poId)}`) : undefined;
  const sent = await deps
    .messenger(ctx.orgId)
    .send({ to, channel, body, subject, thread: thread ?? undefined });
  await recordFollowUp(ctx, {
    poId,
    body,
    provider: sent.provider,
    externalId: sent.externalId,
    email: sentEmailDetails(sent, subject),
  });
  return { sent: true };
}

// ---------------------------------------------------------------------------
// Inbound supplier messages: read with Claude (or rules), then apply (5.4)

export async function receiveSupplierMessage(
  deps: AgentDeps,
  data: {
    orgId: string;
    from: string;
    body: string;
    channel: SupplierChannel;
    provider: string;
    externalId?: string;
    /** Email only: subject, thread and attachment details, stored with the message. */
    email?: EmailDetails;
  },
) {
  const ctx = await contextFor(deps, data.orgId);
  const supplier = await findSupplierByAddress(ctx, data.from);
  if (!supplier) return { matched: false as const };
  const order =
    (data.email?.threadId
      ? await orderForEmailThread(ctx, supplier.id, data.email.threadId)
      : null) ??
    (await findOrderForReply(
      ctx,
      supplier.id,
      [data.email?.subject, data.body].filter(Boolean).join("\n"),
    ));
  const lines = order ? await ctx.db.select().from(poLines).where(eq(poLines.poId, order.id)) : [];
  const { reply, parser } = await parseSupplierReply(
    data.body,
    order
      ? {
          reference: orderReference(order.id),
          lines: lines.map((l) => ({
            description: l.description,
            unit: l.unit,
            qtyOrdered: l.qtyOrdered,
            unitPrice: l.unitPrice,
          })),
        }
      : null,
    deps.claude(),
  );
  const result = await recordSupplierReply(ctx, {
    supplierId: supplier.id,
    body: data.body,
    parsed: reply,
    parser,
    provider: data.provider,
    channel: data.channel,
    externalId: data.externalId,
    poId: order?.id,
    email: data.email,
  });
  return { matched: true as const, ...result, parser };
}

export async function supplierMessageHandler(
  deps: AgentDeps,
  data: Parameters<typeof receiveSupplierMessage>[1],
  step: Step,
) {
  const result = await run(step, "read-reply", () => receiveSupplierMessage(deps, data));
  if (result.matched && result.poId) {
    await step.sendEvent("reply-recorded", [
      {
        name: EVENTS.replyRecorded,
        data: { orgId: data.orgId, poId: result.poId, status: result.status },
      },
    ]);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Invoices: 5.6 match → 5.7 post bill, or 5.8 credit request after the owner approves

export async function processInvoice(deps: AgentDeps, ctx: ServiceContext, invoiceId: string) {
  const match = await matchInvoice(ctx, invoiceId);
  if (match.result === "matched") {
    const posted = await postBill(ctx, invoiceId, deps.accounting());
    return { outcome: "posted" as const, externalId: posted.externalId ?? null };
  }
  if (match.result === "mismatch") {
    const { approvalId } = await draftCreditRequest(ctx, invoiceId);
    return {
      outcome: "credit_request_drafted" as const,
      approvalId,
      creditAmount: match.creditAmount,
    };
  }
  if (match.result === "waiting_for_delivery_check") {
    const [row] = await ctx.db
      .select({ poId: invoices.poId })
      .from(invoices)
      .where(eq(invoices.id, invoiceId));
    return { outcome: "waiting_for_delivery_check" as const, poId: row?.poId ?? null };
  }
  return { outcome: "no_order" as const };
}

export async function invoiceHandler(
  deps: AgentDeps,
  data: { orgId: string; invoiceId: string },
  step: Step,
) {
  const ctx = await contextFor(deps, data.orgId);
  let result = await run(step, "match-invoice", () => processInvoice(deps, ctx, data.invoiceId));

  if (result.outcome === "waiting_for_delivery_check" && result.poId) {
    const checked = await step.waitForEvent("wait-for-delivery-check", {
      event: EVENTS.deliveryChecked,
      timeout: "7d",
      if: `async.data.poId == "${result.poId}"`,
    });
    if (!checked) return { outcome: "delivery_never_checked" as const };
    result = await run(step, "match-invoice-after-check", () =>
      processInvoice(deps, ctx, data.invoiceId),
    );
  }
  if (result.outcome !== "credit_request_drafted") return result;

  for (let round = 0; round < MAX_ROUNDS; round++) {
    if (!(await waitForDecision(step, ctx, result.approvalId, round))) {
      return { outcome: "no_decision" as const, approvalId: result.approvalId };
    }
    const sent = await run(step, `send-credit-request-${round}`, () =>
      sendCreditRequest(ctx, data.invoiceId, deps.messenger(ctx.orgId)),
    );
    if (sent.sent || sent.reason === "already_sent")
      return { outcome: "credit_requested" as const };
    if (sent.reason === "skipped") return { outcome: "credit_request_skipped" as const };
    if (sent.reason === "undo_window_open")
      await step.sleepUntil(`credit-undo-window-${round}`, sent.retryAt!);
  }
  return { outcome: "gave_up" as const };
}
