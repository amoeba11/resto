/**
 * 5.2 Draft order (qty, supplier, price) and the "Within limits?" decision that follows it.
 */
import {
  approvals,
  outlets,
  poLines,
  purchaseOrders,
  suppliers,
  type Db,
  type OrderFlag,
} from "@resto/db";
import {
  checkPurchaseOrder,
  type GuardrailReason,
  type GuardrailVerdict,
  type OrderingLimits,
} from "@resto/guardrails";
import { and, desc, eq, gte, inArray, ne } from "drizzle-orm";
import { audit, logAgentAction } from "../audit";
import { nowOf, ORDERING_AGENT, type ServiceContext } from "../context";
import { shortDate, startOfWeek } from "../dates";
import { invariant, notFound } from "../errors";
import { loadOrderingLimits } from "../limits";
import { round2, usd } from "../text";
import { calculateNeed, ON_ORDER_STATUSES, type NeedLine } from "./need";

export type DraftResult = {
  poId: string;
  supplierId: string;
  supplierName: string;
  deliveryDate: string;
  total: number;
  lineCount: number;
  /** True when an earlier draft for the same supplier and day was refreshed instead of duplicated. */
  refreshed: boolean;
};

export async function draftOrders(
  ctx: ServiceContext,
  options: { outletId: string; supplierId?: string; buffer?: number },
): Promise<DraftResult[]> {
  const { db, orgId } = ctx;
  const [outlet] = await db
    .select()
    .from(outlets)
    .where(and(eq(outlets.orgId, orgId), eq(outlets.id, options.outletId)));
  if (!outlet) throw notFound("Outlet", options.outletId);

  const need = await calculateNeed(ctx, options);
  const groups = new Map<string, NeedLine[]>();
  for (const line of need) {
    const key = `${line.supplierId}|${line.deliveryDate}`;
    groups.set(key, [...(groups.get(key) ?? []), line]);
  }

  const results: DraftResult[] = [];
  for (const lines of groups.values()) {
    const first = lines[0]!;
    const result = await db.transaction(async (tx) => {
      const [supplier] = await tx
        .select()
        .from(suppliers)
        .where(eq(suppliers.id, first.supplierId));
      const total = round2(lines.reduce((sum, l) => sum + round2(l.qty * l.unitPrice), 0));
      const flags: OrderFlag[] = [];
      if (supplier && supplier.minOrderValue > 0 && total < supplier.minOrderValue) {
        flags.push({
          code: "below_supplier_minimum",
          message: `${usd(total)} is under ${supplier.name}'s ${usd(supplier.minOrderValue)} minimum`,
          at: nowOf(ctx).toISOString(),
        });
      }
      const reasoning = describeDraft(
        outlet.name,
        first.supplierName,
        first.deliveryDate,
        lines,
        total,
      );

      // One draft per outlet, supplier and delivery day: refresh an existing draft rather than duplicate it.
      const [existing] = await tx
        .select()
        .from(purchaseOrders)
        .where(
          and(
            eq(purchaseOrders.orgId, orgId),
            eq(purchaseOrders.outletId, options.outletId),
            eq(purchaseOrders.supplierId, first.supplierId),
            eq(purchaseOrders.deliveryDate, first.deliveryDate),
            eq(purchaseOrders.status, "drafted"),
          ),
        );
      if (existing) {
        const [pending] = await tx
          .select({ id: approvals.id })
          .from(approvals)
          .where(
            and(
              eq(approvals.subjectType, "purchase_order"),
              eq(approvals.subjectId, existing.id),
              eq(approvals.status, "pending"),
            ),
          );
        // The owner may be looking at this one right now; leave it alone.
        if (pending) return null;
        await tx.delete(poLines).where(eq(poLines.poId, existing.id));
        await tx
          .update(purchaseOrders)
          .set({ total, flags, reasoning })
          .where(eq(purchaseOrders.id, existing.id));
      }

      const poId =
        existing?.id ??
        (
          await tx
            .insert(purchaseOrders)
            .values({
              orgId,
              outletId: options.outletId,
              supplierId: first.supplierId,
              status: "drafted",
              deliveryDate: first.deliveryDate,
              total,
              flags,
              reasoning,
              channel: supplier?.preferredChannel ?? "whatsapp",
            })
            .returning({ id: purchaseOrders.id })
        )[0]!.id;

      await tx.insert(poLines).values(
        lines.map((l) => ({
          orgId,
          poId,
          itemId: l.itemId,
          description: l.description,
          unit: l.unit,
          qtySuggested: l.qty,
          qtyOrdered: l.qty,
          unitPrice: l.unitPrice,
          explanation: l.explanation,
        })),
      );

      await logAgentAction(tx, orgId, {
        agent: "ordering",
        kind: "draft_order",
        status: "done",
        outletId: options.outletId,
        summary: `Drafted ${first.supplierName} order for ${outlet.name} · ${usd(total)}`,
        subject: { type: "purchase_order", id: poId },
        input: { outletId: options.outletId, deliveryDate: first.deliveryDate },
        reasoning,
        outcome: { total, lines: lines.length },
      });
      await audit(
        tx,
        orgId,
        ORDERING_AGENT,
        existing ? "po.redrafted" : "po.drafted",
        { type: "purchase_order", id: poId },
        {
          total,
          deliveryDate: first.deliveryDate,
          lines: lines.map((l) => ({ itemId: l.itemId, qty: l.qty, unitPrice: l.unitPrice })),
        },
      );

      return {
        poId,
        supplierId: first.supplierId,
        supplierName: first.supplierName,
        deliveryDate: first.deliveryDate,
        total,
        lineCount: lines.length,
        refreshed: Boolean(existing),
      };
    });
    if (result) results.push(result);
  }
  return results;
}

function describeDraft(
  outlet: string,
  supplier: string,
  deliveryDate: string,
  lines: NeedLine[],
  total: number,
) {
  const forecastLines = lines.filter((l) => l.explanation.forecastSource === "forecast").length;
  const basis =
    forecastLines === lines.length
      ? "Each quantity covers the forecast for that day plus a buffer, or tops up to par if that is higher,"
      : "Quantities cover forecast demand where there is one and top up to par otherwise,";
  return `${lines.length} item${lines.length === 1 ? "" : "s"} from ${supplier} for ${outlet}, arriving ${shortDate(
    deliveryDate,
  )}, ${usd(total)} in total. ${basis} after stock on hand and orders already on the way, rounded up to whole cases.`;
}

/** Runs the owner's limits against an order as it stands now. Used at review and again at send time. */
export async function evaluateOrderLimits(
  ctx: ServiceContext,
  tx: Db,
  order: typeof purchaseOrders.$inferSelect,
  supplier: typeof suppliers.$inferSelect,
): Promise<{ verdict: GuardrailVerdict; limits: OrderingLimits; weekSpendSoFar: number }> {
  const { orgId } = ctx;
  const poId = order.id;
  const lines = await tx.select().from(poLines).where(eq(poLines.poId, poId));
  const limits = await loadOrderingLimits(tx, orgId, order.outletId);

  const weekRows = await tx
    .select({ total: purchaseOrders.total })
    .from(purchaseOrders)
    .where(
      and(
        eq(purchaseOrders.orgId, orgId),
        eq(purchaseOrders.outletId, order.outletId),
        ne(purchaseOrders.id, poId),
        inArray(purchaseOrders.status, [...ON_ORDER_STATUSES, "delivered", "checked"]),
        gte(purchaseOrders.approvedAt, startOfWeek(nowOf(ctx))),
      ),
    );
  const weekSpendSoFar = round2(weekRows.reduce((s, r) => s + r.total, 0));

  // What we last paid this supplier for each item, to catch price creep between orders.
  const history = lines.length
    ? await tx
        .select({ line: poLines })
        .from(poLines)
        .innerJoin(purchaseOrders, eq(purchaseOrders.id, poLines.poId))
        .where(
          and(
            eq(purchaseOrders.orgId, orgId),
            eq(purchaseOrders.supplierId, supplier.id),
            ne(purchaseOrders.id, poId),
            inArray(purchaseOrders.status, ["delivered", "checked"]),
            inArray(
              poLines.itemId,
              lines.map((l) => l.itemId),
            ),
          ),
        )
        .orderBy(desc(purchaseOrders.checkedAt))
    : [];
  const lastPaid = (itemId: string) => {
    const prev = history.find((h) => h.line.itemId === itemId)?.line;
    return prev ? (prev.confirmedUnitPrice ?? prev.unitPrice) : null;
  };

  const verdict = checkPurchaseOrder(
    {
      supplierId: supplier.id,
      supplierName: supplier.name,
      total: order.total,
      minOrderValue: supplier.minOrderValue,
      weekSpendSoFar,
      lines: lines
        .filter((l) => l.qtyOrdered > 0)
        .map((l) => ({
          description: l.description,
          unitPrice: l.unitPrice,
          lastPaidPrice: lastPaid(l.itemId),
        })),
    },
    limits,
  );
  return { verdict, limits, weekSpendSoFar };
}

export type ReviewResult =
  | { decision: "auto"; reasons: [] }
  | { decision: "needs_approval"; reasons: GuardrailReason[]; approvalId: string };

/**
 * "Within limits?" Runs the owner's limits against a drafted order. Inside the limits, the order
 * is approved for sending; otherwise an approval request goes to the owner (Approve, Edit or Skip).
 */
export async function reviewOrder(ctx: ServiceContext, poId: string): Promise<ReviewResult> {
  const { db, orgId } = ctx;
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ order: purchaseOrders, supplier: suppliers, outlet: outlets })
      .from(purchaseOrders)
      .innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId))
      .innerJoin(outlets, eq(outlets.id, purchaseOrders.outletId))
      .where(and(eq(purchaseOrders.orgId, orgId), eq(purchaseOrders.id, poId)));
    if (!row) throw notFound("Order", poId);
    const { order, supplier, outlet } = row;
    invariant(order.status === "drafted", "invalid_state", `Order is ${order.status}, not drafted`);

    const [pending] = await tx
      .select()
      .from(approvals)
      .where(
        and(
          eq(approvals.subjectType, "purchase_order"),
          eq(approvals.subjectId, poId),
          eq(approvals.status, "pending"),
        ),
      );
    if (pending)
      return {
        decision: "needs_approval",
        reasons: pending.reasons as GuardrailReason[],
        approvalId: pending.id,
      };

    const { verdict, limits, weekSpendSoFar } = await evaluateOrderLimits(ctx, tx, order, supplier);
    const subject = { type: "purchase_order", id: poId };

    if (verdict.decision === "auto") {
      await tx
        .update(purchaseOrders)
        .set({ status: "approved", approvedAt: nowOf(ctx) })
        .where(eq(purchaseOrders.id, poId));
      await logAgentAction(tx, orgId, {
        agent: "ordering",
        kind: "approve_within_limits",
        status: "done",
        outletId: order.outletId,
        summary: `${supplier.name} order for ${outlet.name} is within your limits · ${usd(order.total)}`,
        subject,
        input: { limits, weekSpendSoFar },
      });
      await audit(tx, orgId, ORDERING_AGENT, "po.approved_within_limits", subject, {
        total: order.total,
        limits,
      });
      return { decision: "auto", reasons: [] };
    }

    const [created] = await tx
      .insert(approvals)
      .values({
        orgId,
        outletId: order.outletId,
        agent: "ordering",
        kind: "purchase_order",
        title: `${supplier.name} order · ${outlet.name}`,
        reason:
          verdict.reasons.length > 1
            ? `${verdict.reasons[0]!.message} (+${verdict.reasons.length - 1} more)`
            : verdict.reasons[0]!.message,
        reasons: verdict.reasons,
        value: order.total,
        subjectType: "purchase_order",
        subjectId: poId,
        payload: { poId, deliveryDate: order.deliveryDate },
        requestedAt: nowOf(ctx),
      })
      .returning({ id: approvals.id });
    await logAgentAction(tx, orgId, {
      agent: "ordering",
      kind: "request_approval",
      status: "pending_approval",
      outletId: order.outletId,
      summary: `Asked you to approve ${supplier.name} order for ${outlet.name} · ${usd(order.total)}`,
      subject,
      reasoning: verdict.reasons.map((r) => r.message).join("; "),
    });
    await audit(tx, orgId, ORDERING_AGENT, "approval.requested", subject, {
      approvalId: created!.id,
      reasons: verdict.reasons,
    });
    return { decision: "needs_approval", reasons: verdict.reasons, approvalId: created!.id };
  });
}
