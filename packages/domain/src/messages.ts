/**
 * Email threading for supplier messages: which conversation an order lives in, so follow-ups and
 * credit requests land in the supplier's existing thread and replies find their order.
 */
import { purchaseOrders, supplierMessages, type MessageAttachmentMeta } from "@resto/db";
import type { SentMessage } from "@resto/shared";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import type { ServiceContext } from "./context";

/** Email details stored with a message; all null for WhatsApp and SMS. */
export type EmailDetails = {
  subject?: string | null;
  threadId?: string | null;
  internetMessageId?: string | null;
  attachments?: MessageAttachmentMeta[];
};

/** The columns to store for a message an adapter just sent. */
export function sentEmailDetails(sent: SentMessage, subject: string | undefined): EmailDetails {
  return {
    subject: subject ?? null,
    threadId: sent.threadId ?? null,
    internetMessageId: sent.internetMessageId ?? null,
  };
}

export const replySubject = (subject: string) =>
  /^re:/i.test(subject.trim()) ? subject.trim() : `Re: ${subject.trim()}`;

/** The latest email in an order's conversation, to answer in the same thread. */
export async function emailThreadFor(ctx: ServiceContext, poId: string | null) {
  if (!poId) return null;
  const [last] = await ctx.db
    .select({
      threadId: supplierMessages.threadId,
      internetMessageId: supplierMessages.internetMessageId,
      subject: supplierMessages.subject,
    })
    .from(supplierMessages)
    .where(
      and(
        eq(supplierMessages.orgId, ctx.orgId),
        eq(supplierMessages.poId, poId),
        isNotNull(supplierMessages.threadId),
      ),
    )
    .orderBy(desc(supplierMessages.createdAt));
  if (!last?.threadId) return null;
  return {
    threadId: last.threadId,
    inReplyTo: last.internetMessageId,
    subject: last.subject ? replySubject(last.subject) : null,
  };
}

/** The order an email thread belongs to, if the agent (or the supplier) already linked one. */
export async function orderForEmailThread(
  ctx: ServiceContext,
  supplierId: string,
  threadId: string,
) {
  const [row] = await ctx.db
    .select({ order: purchaseOrders })
    .from(supplierMessages)
    .innerJoin(purchaseOrders, eq(purchaseOrders.id, supplierMessages.poId))
    .where(
      and(
        eq(supplierMessages.orgId, ctx.orgId),
        eq(supplierMessages.supplierId, supplierId),
        eq(supplierMessages.threadId, threadId),
      ),
    )
    .orderBy(desc(supplierMessages.createdAt));
  return row?.order ?? null;
}

/** True when this provider message has already been stored (mail can be seen twice). */
export async function hasSupplierMessage(
  ctx: ServiceContext,
  provider: string,
  externalId: string,
): Promise<boolean> {
  const [row] = await ctx.db
    .select({ id: supplierMessages.id })
    .from(supplierMessages)
    .where(
      and(
        eq(supplierMessages.orgId, ctx.orgId),
        eq(supplierMessages.provider, provider),
        eq(supplierMessages.externalId, externalId),
      ),
    );
  return Boolean(row);
}
