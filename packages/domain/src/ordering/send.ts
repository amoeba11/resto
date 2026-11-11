/**
 * 5.3 Send order by WhatsApp (or the supplier's usual channel).
 *
 * The send gate runs last: an owner-approved order waits until the undo window closes, and an
 * order the agent approved itself is re-checked against the limits as they are right now.
 */
import {
  organisations,
  outlets,
  poLines,
  purchaseOrders,
  supplierMessages,
  suppliers,
} from "@resto/db";
import { sendGate } from "@resto/guardrails";
import { orderReference, type SupplierMessenger } from "@resto/shared";
import { and, eq } from "drizzle-orm";
import { latestApprovalFor } from "../approvals";
import { audit, logAgentAction } from "../audit";
import { nowOf, ORDERING_AGENT, type ServiceContext } from "../context";
import { shortDate } from "../dates";
import { notFound } from "../errors";
import { sentEmailDetails } from "../messages";
import { CHANNEL_LABELS, qtyLabel, usd } from "../text";
import { evaluateOrderLimits, reviewOrder } from "./draft";

export type SendResult =
  | { sent: true; messageId: string; provider: string; reference: string }
  | {
      sent: false;
      reason:
        | "awaiting_approval"
        | "skipped"
        | "undo_window_open"
        | "not_approved"
        | "already_sent"
        | "limits_changed";
      retryAt?: Date;
      approvalId?: string;
    };

export function orderMessage(input: {
  contactName: string | null;
  orgName: string;
  outletName: string;
  outletAddress: string | null;
  deliveryDate: string;
  reference: string;
  lines: { description: string; unit: string; qty: number }[];
}): string {
  const greeting = input.contactName ? `Hi ${input.contactName}` : "Hi";
  const items = input.lines.map((l) => `• ${qtyLabel(l.qty, l.unit)} ${l.description}`).join("\n");
  const where = input.outletAddress
    ? `${input.outletName} (${input.outletAddress})`
    : input.outletName;
  return [
    `${greeting}, this is Resto, the ordering assistant for ${input.orgName}.`,
    `Order ${input.reference} for ${where}, delivery ${shortDate(input.deliveryDate)}:`,
    items,
    "Please reply to confirm quantities, prices and delivery time. Thank you!",
  ].join("\n");
}

/** Carries the order reference, so replies and invoices can be matched even outside the thread. */
export function orderEmailSubject(input: {
  reference: string;
  orgName: string;
  outletName: string;
  deliveryDate: string;
}): string {
  return `Order ${input.reference} · ${input.orgName} ${input.outletName} · delivery ${shortDate(input.deliveryDate)}`;
}

export async function sendOrder(
  ctx: ServiceContext,
  poId: string,
  messenger: SupplierMessenger,
): Promise<SendResult> {
  const { db, orgId } = ctx;
  const [row] = await db
    .select({ order: purchaseOrders, supplier: suppliers, outlet: outlets, org: organisations })
    .from(purchaseOrders)
    .innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId))
    .innerJoin(outlets, eq(outlets.id, purchaseOrders.outletId))
    .innerJoin(organisations, eq(organisations.id, purchaseOrders.orgId))
    .where(and(eq(purchaseOrders.orgId, orgId), eq(purchaseOrders.id, poId)));
  if (!row) throw notFound("Order", poId);
  const { order, supplier, outlet, org } = row;

  if (["sent", "confirmed", "out_for_delivery", "delivered", "checked"].includes(order.status)) {
    return { sent: false, reason: "already_sent" };
  }
  const subject = { type: "purchase_order", id: poId };
  const approval = await latestApprovalFor(db, orgId, subject, "purchase_order");
  if (order.status !== "approved") {
    // Still a draft: say why, so the workflow knows whether to keep waiting or stop.
    if (approval?.status === "skipped")
      return { sent: false, reason: "skipped", approvalId: approval.id };
    if (approval?.status === "pending")
      return { sent: false, reason: "awaiting_approval", approvalId: approval.id };
    return { sent: false, reason: "not_approved" };
  }

  const decided = approval && approval.status !== "pending" ? approval : null;

  if (!decided) {
    // Approved by the agent within limits: check again in case the limits changed since.
    const { verdict } = await evaluateOrderLimits(ctx, db, order, supplier);
    if (verdict.decision !== "auto") {
      await db
        .update(purchaseOrders)
        .set({ status: "drafted", approvedAt: null })
        .where(eq(purchaseOrders.id, poId));
      const review = await reviewOrder(ctx, poId);
      return {
        sent: false,
        reason: "limits_changed",
        approvalId: review.decision === "needs_approval" ? review.approvalId : undefined,
      };
    }
  }

  const gate = sendGate(
    {
      autoApproved: !decided,
      approval: decided ? { status: decided.status, undoUntil: decided.undoUntil } : null,
    },
    nowOf(ctx),
  );
  if (!gate.allowed) {
    return { sent: false, reason: gate.reason, retryAt: gate.retryAt, approvalId: decided?.id };
  }

  const lines = (await db.select().from(poLines).where(eq(poLines.poId, poId))).filter(
    (l) => l.qtyOrdered > 0,
  );
  const reference = orderReference(poId);
  const body = orderMessage({
    contactName: supplier.contactName,
    orgName: org.name,
    outletName: outlet.name,
    outletAddress: outlet.address,
    deliveryDate: order.deliveryDate,
    reference,
    lines: lines.map((l) => ({ description: l.description, unit: l.unit, qty: l.qtyOrdered })),
  });
  const to =
    supplier.preferredChannel === "email" ? supplier.email : (supplier.whatsapp ?? supplier.phone);
  if (!to) throw notFound(`Contact for supplier`, supplier.id);

  const emailSubject =
    supplier.preferredChannel === "email"
      ? orderEmailSubject({
          reference,
          orgName: org.name,
          outletName: outlet.name,
          deliveryDate: order.deliveryDate,
        })
      : undefined;
  const sent = await messenger.send({
    to,
    channel: supplier.preferredChannel,
    body,
    subject: emailSubject,
  });

  return db.transaction(async (tx) => {
    const [message] = await tx
      .insert(supplierMessages)
      .values({
        orgId,
        supplierId: supplier.id,
        poId,
        direction: "out",
        channel: supplier.preferredChannel,
        body,
        externalId: sent.externalId,
        provider: sent.provider,
        ...sentEmailDetails(sent, emailSubject),
      })
      .returning({ id: supplierMessages.id });
    await tx
      .update(purchaseOrders)
      .set({ status: "sent", sentAt: nowOf(ctx), channel: supplier.preferredChannel })
      .where(eq(purchaseOrders.id, poId));
    await logAgentAction(tx, orgId, {
      agent: "ordering",
      kind: "send_order",
      status: "done",
      outletId: order.outletId,
      summary: `Sent ${supplier.name} order for ${outlet.name} by ${CHANNEL_LABELS[supplier.preferredChannel] ?? supplier.preferredChannel} · ${usd(order.total)}`,
      subject,
      toolCalls: [{ tool: "send_message", provider: sent.provider, externalId: sent.externalId }],
    });
    await audit(tx, orgId, ORDERING_AGENT, "po.sent", subject, {
      channel: supplier.preferredChannel,
      provider: sent.provider,
      externalId: sent.externalId,
      approvalId: decided?.id ?? null,
    });
    return { sent: true as const, messageId: message!.id, provider: sent.provider, reference };
  });
}
