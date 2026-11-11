/**
 * 5.4 Track order: confirmations, ETA and flags from supplier replies.
 *
 * The agent reads each reply into a `SupplierReply` (with Claude, or a fallback parser) and this
 * module applies it: confirmed quantities and prices, status, ETA, and flags for short
 * confirmations, substitutions and price rises. A rise above the owner's threshold becomes a
 * price_change approval, with the backup supplier's price when there is one.
 */
import {
  approvals,
  outlets,
  poLines,
  purchaseOrders,
  supplierItems,
  supplierMessages,
  suppliers,
  type OrderFlag,
} from "@resto/db";
import { checkConfirmedPrices } from "@resto/guardrails";
import {
  ORDER_STATUSES,
  type OrderStatus,
  type SupplierChannel,
  type SupplierReply,
} from "@resto/shared";
import { and, asc, desc, eq, gt, inArray } from "drizzle-orm";
import { audit, logAgentAction } from "../audit";
import { nowOf, ORDERING_AGENT, type ServiceContext } from "../context";
import { notFound } from "../errors";
import { loadOrderingLimits } from "../limits";
import type { EmailDetails } from "../messages";
import { bestMatch, qtyLabel, round2, usd } from "../text";

const OPEN_FOR_REPLIES: OrderStatus[] = ["sent", "confirmed", "out_for_delivery"];

const digits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

/** Finds the supplier a WhatsApp/SMS number or email belongs to. */
export async function findSupplierByAddress(ctx: ServiceContext, address: string) {
  const all = await ctx.db.select().from(suppliers).where(eq(suppliers.orgId, ctx.orgId));
  const needle = address.replace(/^whatsapp:/, "").trim();
  if (needle.includes("@"))
    return all.find((s) => s.email?.toLowerCase() === needle.toLowerCase()) ?? null;
  const d = digits(needle);
  if (!d) return null;
  return all.find((s) => [s.whatsapp, s.phone].some((p) => digits(p) && digits(p) === d)) ?? null;
}

/** The order a reply is about: its reference if quoted, otherwise the supplier's latest open order. */
export async function findOrderForReply(ctx: ServiceContext, supplierId: string, body: string) {
  const ref = body.match(/\bPO-([A-Z0-9]{6})\b/i)?.[1]?.toLowerCase();
  const open = await ctx.db
    .select()
    .from(purchaseOrders)
    .where(
      and(
        eq(purchaseOrders.orgId, ctx.orgId),
        eq(purchaseOrders.supplierId, supplierId),
        inArray(purchaseOrders.status, OPEN_FOR_REPLIES),
      ),
    )
    .orderBy(desc(purchaseOrders.sentAt));
  if (ref) {
    const byRef = open.find((o) => o.id.replace(/^po_/, "").startsWith(ref));
    if (byRef) return byRef;
  }
  return open[0] ?? null;
}

function advance(current: OrderStatus, next: OrderStatus): OrderStatus {
  return ORDER_STATUSES.indexOf(next) > ORDER_STATUSES.indexOf(current) ? next : current;
}

export type ReplyResult = {
  messageId: string;
  poId: string | null;
  status: OrderStatus | null;
  flags: OrderFlag[];
  approvalId?: string;
};

export async function recordSupplierReply(
  ctx: ServiceContext,
  input: {
    supplierId: string;
    body: string;
    parsed: SupplierReply;
    provider: string;
    channel?: SupplierChannel;
    externalId?: string;
    poId?: string;
    /** Which parser produced `parsed`, kept in the audit trail. */
    parser?: string;
    email?: EmailDetails;
  },
): Promise<ReplyResult> {
  const { db, orgId } = ctx;
  const now = nowOf(ctx);
  const [supplier] = await db
    .select()
    .from(suppliers)
    .where(and(eq(suppliers.orgId, orgId), eq(suppliers.id, input.supplierId)));
  if (!supplier) throw notFound("Supplier", input.supplierId);

  const order = input.poId
    ? ((
        await db
          .select()
          .from(purchaseOrders)
          .where(and(eq(purchaseOrders.orgId, orgId), eq(purchaseOrders.id, input.poId)))
      )[0] ?? null)
    : await findOrderForReply(ctx, supplier.id, input.body);

  const limits = order ? await loadOrderingLimits(db, orgId, order.outletId) : null;
  const backups =
    order && input.parsed.lines.some((l) => l.unitPrice !== null)
      ? await db
          .select({ offer: supplierItems, supplier: suppliers })
          .from(supplierItems)
          .innerJoin(suppliers, eq(suppliers.id, supplierItems.supplierId))
          .where(and(eq(supplierItems.orgId, orgId), gt(supplierItems.rank, 1)))
          .orderBy(asc(supplierItems.rank))
      : [];

  return db.transaction(async (tx) => {
    const [message] = await tx
      .insert(supplierMessages)
      .values({
        orgId,
        supplierId: supplier.id,
        poId: order?.id ?? null,
        direction: "in",
        channel: input.channel ?? supplier.preferredChannel,
        body: input.body,
        parsed: input.parsed,
        externalId: input.externalId ?? null,
        provider: input.provider,
        ...input.email,
      })
      .returning({ id: supplierMessages.id });

    if (!order) {
      await audit(
        tx,
        orgId,
        { type: "supplier", supplierId: supplier.id },
        "supplier.message_unmatched",
        {
          type: "supplier",
          id: supplier.id,
        },
        { messageId: message!.id },
      );
      return { messageId: message!.id, poId: null, status: null, flags: [] };
    }

    const subject = { type: "purchase_order", id: order.id };
    const lines = await tx.select().from(poLines).where(eq(poLines.poId, order.id));
    const flags: OrderFlag[] = [];
    const at = now.toISOString();
    const mentioned = new Set<string>();
    const priceChecks: { line: (typeof lines)[number]; quoted: number; qty: number }[] = [];

    for (const said of input.parsed.lines) {
      const line = bestMatch(said.item, lines, (l) => l.description);
      if (!line) continue;
      mentioned.add(line.id);
      const update: Partial<typeof poLines.$inferInsert> = {};
      if (said.qty !== null) update.qtyConfirmed = said.qty;
      if (said.unitPrice !== null && round2(said.unitPrice) !== round2(line.unitPrice)) {
        update.confirmedUnitPrice = said.unitPrice;
        priceChecks.push({ line, quoted: said.unitPrice, qty: said.qty ?? line.qtyOrdered });
      }
      if (Object.keys(update).length)
        await tx.update(poLines).set(update).where(eq(poLines.id, line.id));
      if (said.qty !== null && said.qty < line.qtyOrdered) {
        flags.push({
          code: "short_confirmed",
          message: `${supplier.name} can only send ${qtyLabel(said.qty, line.unit)} of ${line.description} (ordered ${qtyLabel(
            line.qtyOrdered,
            line.unit,
          )})`,
          poLineId: line.id,
          at,
        });
      }
      if (said.substitute) {
        flags.push({
          code: "substitution",
          message: `${supplier.name} will substitute ${said.substitute} for ${line.description}`,
          poLineId: line.id,
          at,
        });
      }
    }

    const confirming = ["confirmed", "partially_confirmed"].includes(input.parsed.status);
    if (
      confirming &&
      (input.parsed.allOtherLinesConfirmed || input.parsed.status === "confirmed")
    ) {
      for (const line of lines) {
        if (!mentioned.has(line.id) && line.qtyConfirmed === null) {
          await tx
            .update(poLines)
            .set({ qtyConfirmed: line.qtyOrdered })
            .where(eq(poLines.id, line.id));
        }
      }
    }

    let approvalId: string | undefined;
    if (priceChecks.length) {
      for (const p of priceChecks) {
        flags.push({
          code: "price_changed",
          message: `${p.line.description} quoted at ${usd(p.quoted)}, agreed ${usd(p.line.unitPrice)}`,
          poLineId: p.line.id,
          at,
        });
      }
      const overThreshold = checkConfirmedPrices(
        priceChecks.map((p) => ({
          description: p.line.description,
          agreedPrice: p.line.unitPrice,
          quotedPrice: p.quoted,
        })),
        limits?.priceRiseThresholdPct ?? null,
      );
      if (overThreshold.length) {
        const extra = round2(
          priceChecks.reduce((s, p) => s + Math.max(0, p.quoted - p.line.unitPrice) * p.qty, 0),
        );
        const backupNotes = priceChecks.flatMap((p) => {
          const backup = backups.find(
            (b) => b.offer.itemId === p.line.itemId && b.supplier.id !== supplier.id,
          );
          return backup
            ? [
                `${backup.supplier.name} sells ${p.line.description} for ${usd(backup.offer.unitPrice)}`,
              ]
            : [];
        });
        const [outlet] = await tx.select().from(outlets).where(eq(outlets.id, order.outletId));
        const [created] = await tx
          .insert(approvals)
          .values({
            orgId,
            outletId: order.outletId,
            agent: "ordering",
            kind: "price_change",
            title: `${supplier.name} price rise · ${outlet?.name ?? order.outletId}`,
            reason: [overThreshold[0]!.message, ...backupNotes].join(". "),
            reasons: overThreshold,
            value: extra,
            subjectType: "purchase_order",
            subjectId: order.id,
            payload: {
              poId: order.id,
              lines: priceChecks.map((p) => ({
                poLineId: p.line.id,
                agreed: p.line.unitPrice,
                quoted: p.quoted,
              })),
              backups: backupNotes,
            },
            requestedAt: now,
          })
          .returning({ id: approvals.id });
        approvalId = created!.id;
      }
    }

    let status = order.status;
    if (confirming) status = advance(status, "confirmed");
    if (input.parsed.status === "out_for_delivery") status = advance(status, "out_for_delivery");
    if (input.parsed.status === "delivered") status = advance(status, "delivered");
    if (input.parsed.status === "declined") {
      flags.push({
        code: "declined",
        message: `${supplier.name} declined the order: ${input.parsed.summary}`,
        at,
      });
    }

    const updatedLines = await tx.select().from(poLines).where(eq(poLines.poId, order.id));
    const total = round2(
      updatedLines.reduce(
        (s, l) =>
          s + round2((l.qtyConfirmed ?? l.qtyOrdered) * (l.confirmedUnitPrice ?? l.unitPrice)),
        0,
      ),
    );
    await tx
      .update(purchaseOrders)
      .set({
        status,
        total,
        eta: input.parsed.eta ?? order.eta,
        flags: [...order.flags, ...flags],
        confirmedAt: status !== order.status && status === "confirmed" ? now : order.confirmedAt,
        deliveredAt: status === "delivered" && !order.deliveredAt ? now : order.deliveredAt,
      })
      .where(eq(purchaseOrders.id, order.id));

    await logAgentAction(tx, orgId, {
      agent: "ordering",
      kind: "track_order",
      status: approvalId ? "pending_approval" : "done",
      outletId: order.outletId,
      summary: `${supplier.name}: ${input.parsed.summary}`,
      subject,
      input: { body: input.body },
      outcome: { parsed: input.parsed, status, flags, parser: input.parser ?? null },
    });
    await audit(
      tx,
      orgId,
      { type: "supplier", supplierId: supplier.id },
      "po.reply_received",
      subject,
      {
        messageId: message!.id,
        from: order.status,
        to: status,
        flags: flags.map((f) => f.code),
        approvalId: approvalId ?? null,
        parser: input.parser ?? null,
      },
    );
    return { messageId: message!.id, poId: order.id, status, flags, approvalId };
  });
}

/** Records a follow-up the agent sent (e.g. chasing a missing confirmation). */
export async function recordFollowUp(
  ctx: ServiceContext,
  input: { poId: string; body: string; provider: string; externalId: string; email?: EmailDetails },
): Promise<void> {
  const { db, orgId } = ctx;
  const [order] = await db
    .select({ order: purchaseOrders, supplier: suppliers })
    .from(purchaseOrders)
    .innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId))
    .where(and(eq(purchaseOrders.orgId, orgId), eq(purchaseOrders.id, input.poId)));
  if (!order) throw notFound("Order", input.poId);
  await db.transaction(async (tx) => {
    await tx.insert(supplierMessages).values({
      orgId,
      supplierId: order.supplier.id,
      poId: input.poId,
      direction: "out",
      channel: order.order.channel ?? order.supplier.preferredChannel,
      body: input.body,
      provider: input.provider,
      externalId: input.externalId,
      ...input.email,
    });
    await logAgentAction(tx, orgId, {
      agent: "ordering",
      kind: "follow_up",
      status: "done",
      outletId: order.order.outletId,
      summary: `Sent a follow-up to ${order.supplier.name}`,
      subject: { type: "purchase_order", id: input.poId },
    });
    await audit(
      tx,
      orgId,
      ORDERING_AGENT,
      "po.follow_up_sent",
      { type: "purchase_order", id: input.poId },
      {
        provider: input.provider,
        externalId: input.externalId,
      },
    );
  });
}

/** Flags an order the supplier never confirmed, so it shows up before service rather than during it. */
export async function flagOrder(
  ctx: ServiceContext,
  poId: string,
  flag: Omit<OrderFlag, "at">,
): Promise<void> {
  const { db, orgId } = ctx;
  const [order] = await db
    .select()
    .from(purchaseOrders)
    .where(and(eq(purchaseOrders.orgId, orgId), eq(purchaseOrders.id, poId)));
  if (!order) throw notFound("Order", poId);
  if (order.flags.some((f) => f.code === flag.code && f.poLineId === flag.poLineId)) return;
  await db.transaction(async (tx) => {
    await tx
      .update(purchaseOrders)
      .set({ flags: [...order.flags, { ...flag, at: nowOf(ctx).toISOString() }] })
      .where(eq(purchaseOrders.id, poId));
    await audit(
      tx,
      orgId,
      ORDERING_AGENT,
      "po.flagged",
      { type: "purchase_order", id: poId },
      { flag },
    );
  });
}
