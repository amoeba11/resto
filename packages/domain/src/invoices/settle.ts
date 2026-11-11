/**
 * 5.7 Post bill to accounting when the invoice matches.
 * 5.8 Credit request when it doesn't: drafted by the agent, approved by the owner, then sent.
 *
 * A mismatch never posts a bill (spec 3, level 2).
 */
import {
  approvals,
  invoiceLines,
  invoices,
  matches,
  organisations,
  purchaseOrders,
  supplierMessages,
  suppliers,
  type MatchDiscrepancy,
} from "@resto/db";
import { sendGate } from "@resto/guardrails";
import type { AccountingSystem, SupplierMessenger } from "@resto/shared";
import { and, desc, eq } from "drizzle-orm";
import { latestApprovalFor } from "../approvals";
import { audit, logAgentAction } from "../audit";
import { nowOf, ORDERING_AGENT, type ServiceContext } from "../context";
import { invariant, notFound } from "../errors";
import { shortDate } from "../dates";
import { emailThreadFor, sentEmailDetails } from "../messages";
import { usd } from "../text";

async function loadInvoice(ctx: ServiceContext, invoiceId: string) {
  const [row] = await ctx.db
    .select({ invoice: invoices, supplier: suppliers, org: organisations })
    .from(invoices)
    .innerJoin(suppliers, eq(suppliers.id, invoices.supplierId))
    .innerJoin(organisations, eq(organisations.id, invoices.orgId))
    .where(and(eq(invoices.orgId, ctx.orgId), eq(invoices.id, invoiceId)));
  if (!row) throw notFound("Invoice", invoiceId);
  return row;
}

export async function postBill(
  ctx: ServiceContext,
  invoiceId: string,
  accounting: AccountingSystem,
) {
  const { invoice, supplier, org } = await loadInvoice(ctx, invoiceId);
  if (invoice.status === "posted")
    return { posted: false as const, reason: "already_posted", externalId: invoice.externalBillId };
  invariant(
    invoice.status === "matched",
    "invalid_state",
    `Only matched invoices are posted (this one is ${invoice.status})`,
  );

  const lines = await ctx.db
    .select()
    .from(invoiceLines)
    .where(eq(invoiceLines.invoiceId, invoice.id));
  const { externalId } = await accounting.postBill({
    supplierId: supplier.id,
    supplierName: supplier.name,
    invoiceNumber: invoice.number,
    invoiceDate: invoice.invoiceDate,
    currency: org.currency,
    total: invoice.total,
    lines: lines.map((l) => ({
      description: l.description,
      qty: l.qty,
      unitPrice: l.unitPrice,
      amount: l.amount,
    })),
  });

  await ctx.db.transaction(async (tx) => {
    await tx
      .update(invoices)
      .set({ status: "posted", externalBillId: externalId, postedAt: nowOf(ctx) })
      .where(eq(invoices.id, invoice.id));
    await logAgentAction(tx, ctx.orgId, {
      agent: "ordering",
      kind: "post_bill",
      status: "done",
      summary: `Posted ${[supplier.name, "invoice", invoice.number].filter(Boolean).join(" ")} to ${accounting.provider} · ${usd(invoice.total)}`,
      subject: { type: "invoice", id: invoice.id },
      toolCalls: [{ tool: "post_bill", provider: accounting.provider, externalId }],
    });
    await audit(
      tx,
      ctx.orgId,
      ORDERING_AGENT,
      "invoice.posted",
      { type: "invoice", id: invoice.id },
      {
        provider: accounting.provider,
        externalId,
      },
    );
  });
  return { posted: true as const, externalId };
}

export function creditRequestMessage(input: {
  contactName: string | null;
  orgName: string;
  invoiceNumber: string | null;
  orderDate: string | null;
  discrepancies: MatchDiscrepancy[];
  creditAmount: number;
}): string {
  const greeting = input.contactName ? `Hi ${input.contactName}` : "Hi";
  const which = input.invoiceNumber ? `invoice ${input.invoiceNumber}` : "your latest invoice";
  const forOrder = input.orderDate ? ` for our ${shortDate(input.orderDate)} order` : "";
  const issues = input.discrepancies
    .filter((d) => d.creditDue > 0)
    .map((d) => `• ${d.message} (${usd(d.creditDue)})`);
  return [
    `${greeting}, this is Resto for ${input.orgName}. We checked ${which}${forOrder} against the order and what was delivered:`,
    ...issues,
    `Could you send a credit note for ${usd(input.creditAmount)}? Thank you!`,
  ].join("\n");
}

/** 5.8 Drafts the credit request and asks the owner. Safe to call more than once. */
export async function draftCreditRequest(
  ctx: ServiceContext,
  invoiceId: string,
): Promise<{ approvalId: string }> {
  const { invoice, supplier, org } = await loadInvoice(ctx, invoiceId);
  invariant(
    invoice.status === "mismatch",
    "invalid_state",
    `Invoice is ${invoice.status}, not a mismatch`,
  );

  const existing = await latestApprovalFor(
    ctx.db,
    ctx.orgId,
    { type: "invoice", id: invoice.id },
    "credit_request",
  );
  if (existing && existing.status === "pending") return { approvalId: existing.id };

  const [match] = await ctx.db
    .select()
    .from(matches)
    .where(eq(matches.invoiceId, invoice.id))
    .orderBy(desc(matches.createdAt))
    .limit(1);
  invariant(match && match.creditAmount > 0, "invalid_state", "No credit is due on this invoice");
  const [order] = await ctx.db
    .select()
    .from(purchaseOrders)
    .where(eq(purchaseOrders.id, match.poId));

  const message = creditRequestMessage({
    contactName: supplier.contactName,
    orgName: org.name,
    invoiceNumber: invoice.number,
    orderDate: order?.deliveryDate ?? null,
    discrepancies: match.discrepancies,
    creditAmount: match.creditAmount,
  });

  return ctx.db.transaction(async (tx) => {
    const [approval] = await tx
      .insert(approvals)
      .values({
        orgId: ctx.orgId,
        outletId: order?.outletId ?? null,
        agent: "ordering",
        kind: "credit_request",
        title: `Credit request to ${supplier.name}`,
        reason: match.discrepancies[0]?.message ?? "Invoice doesn't match the order",
        reasons: match.discrepancies.map((d) => ({ code: d.code, message: d.message })),
        value: match.creditAmount,
        subjectType: "invoice",
        subjectId: invoice.id,
        payload: { invoiceId: invoice.id, matchId: match.id, message },
        requestedAt: nowOf(ctx),
      })
      .returning({ id: approvals.id });
    await logAgentAction(tx, ctx.orgId, {
      agent: "ordering",
      kind: "draft_credit_request",
      status: "pending_approval",
      outletId: order?.outletId ?? null,
      summary: `Drafted a ${usd(match.creditAmount)} credit request to ${supplier.name}`,
      subject: { type: "invoice", id: invoice.id },
      outcome: { message },
    });
    await audit(
      tx,
      ctx.orgId,
      ORDERING_AGENT,
      "approval.requested",
      { type: "invoice", id: invoice.id },
      {
        approvalId: approval!.id,
        kind: "credit_request",
        creditAmount: match.creditAmount,
      },
    );
    return { approvalId: approval!.id };
  });
}

export type CreditSendResult =
  | { sent: true; provider: string; externalId: string }
  | {
      sent: false;
      reason: "awaiting_approval" | "skipped" | "undo_window_open" | "already_sent";
      retryAt?: Date;
    };

/** Sends an owner-approved credit request once the undo window has closed. */
export async function sendCreditRequest(
  ctx: ServiceContext,
  invoiceId: string,
  messenger: SupplierMessenger,
): Promise<CreditSendResult> {
  const { invoice, supplier } = await loadInvoice(ctx, invoiceId);
  if (invoice.status === "credit_requested") return { sent: false, reason: "already_sent" };
  const approval = await latestApprovalFor(
    ctx.db,
    ctx.orgId,
    { type: "invoice", id: invoice.id },
    "credit_request",
  );
  invariant(approval, "invalid_state", "No credit request has been drafted for this invoice");

  const gate = sendGate(
    { autoApproved: false, approval: { status: approval.status, undoUntil: approval.undoUntil } },
    nowOf(ctx),
  );
  if (!gate.allowed) return { sent: false, reason: gate.reason, retryAt: gate.retryAt };

  const edited = (approval.edits as { message?: string } | null)?.message;
  const body = edited?.trim() || String(approval.payload.message ?? "");
  const to =
    supplier.preferredChannel === "email" ? supplier.email : (supplier.whatsapp ?? supplier.phone);
  if (!to) throw notFound("Contact for supplier", supplier.id);
  const email = supplier.preferredChannel === "email";
  const thread = email ? await emailThreadFor(ctx, invoice.poId) : null;
  const emailSubject = email
    ? (thread?.subject ??
      `Credit request${invoice.number ? ` · invoice ${invoice.number}` : ""} · ${supplier.name}`)
    : undefined;
  const sent = await messenger.send({
    to,
    channel: supplier.preferredChannel,
    body,
    subject: emailSubject,
    thread: thread ?? undefined,
  });

  await ctx.db.transaction(async (tx) => {
    await tx.insert(supplierMessages).values({
      orgId: ctx.orgId,
      supplierId: supplier.id,
      poId: invoice.poId,
      direction: "out",
      channel: supplier.preferredChannel,
      body,
      provider: sent.provider,
      externalId: sent.externalId,
      ...sentEmailDetails(sent, emailSubject),
    });
    await tx
      .update(invoices)
      .set({ status: "credit_requested" })
      .where(eq(invoices.id, invoice.id));
    await logAgentAction(tx, ctx.orgId, {
      agent: "ordering",
      kind: "send_credit_request",
      status: "done",
      summary: `Sent a ${usd(approval.value ?? 0)} credit request to ${supplier.name}`,
      subject: { type: "invoice", id: invoice.id },
      toolCalls: [{ tool: "send_message", provider: sent.provider, externalId: sent.externalId }],
    });
    await audit(
      tx,
      ctx.orgId,
      ORDERING_AGENT,
      "invoice.credit_requested",
      { type: "invoice", id: invoice.id },
      {
        approvalId: approval.id,
        provider: sent.provider,
        externalId: sent.externalId,
      },
    );
  });
  return { sent: true, provider: sent.provider, externalId: sent.externalId };
}
