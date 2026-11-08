/**
 * 5.5 Delivery check: staff tick items off against the order. Received stock is added to the
 * outlet's on-hand count, and short deliveries are flagged for the invoice match.
 */
import {
  deliveries,
  poLines,
  purchaseOrders,
  stockLevels,
  suppliers,
  type DeliveryChecklist,
  type OrderFlag,
} from "@resto/db";
import { and, eq, sql } from "drizzle-orm";
import { audit } from "../audit";
import { nowOf, type ServiceContext } from "../context";
import { invariant, notFound } from "../errors";
import { qtyLabel } from "../text";

export type DeliveryCheckInput = {
  poId: string;
  memberId: string;
  /** Quantities received. Lines left out are taken as received in full (as confirmed). */
  lines?: { poLineId: string; qtyReceived: number }[];
  checklist: DeliveryChecklist;
  notes?: string;
};

export type DeliveryCheckResult = {
  deliveryId: string;
  shortLines: { poLineId: string; description: string; expected: number; received: number }[];
};

const CHECKABLE = ["sent", "confirmed", "out_for_delivery", "delivered"];

export async function checkInDelivery(
  ctx: ServiceContext,
  input: DeliveryCheckInput,
): Promise<DeliveryCheckResult> {
  const { db, orgId } = ctx;
  const now = nowOf(ctx);
  invariant(
    input.checklist.countedAgainstOrder && input.checklist.temperaturesOk,
    "invalid_input",
    "Count items against the order and check temperatures before completing check-in",
  );

  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ order: purchaseOrders, supplier: suppliers })
      .from(purchaseOrders)
      .innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId))
      .where(and(eq(purchaseOrders.orgId, orgId), eq(purchaseOrders.id, input.poId)));
    if (!row) throw notFound("Order", input.poId);
    const { order, supplier } = row;
    invariant(
      CHECKABLE.includes(order.status),
      "invalid_state",
      `Order is ${order.status}; nothing to check in`,
    );

    const lines = await tx.select().from(poLines).where(eq(poLines.poId, order.id));
    for (const given of input.lines ?? []) {
      invariant(
        lines.some((l) => l.id === given.poLineId),
        "invalid_input",
        `Line ${given.poLineId} is not on this order`,
      );
      invariant(
        given.qtyReceived >= 0,
        "invalid_input",
        "Received quantities must be zero or more",
      );
    }

    const flags: OrderFlag[] = [];
    const shortLines: DeliveryCheckResult["shortLines"] = [];
    for (const line of lines) {
      const expected = line.qtyConfirmed ?? line.qtyOrdered;
      const received = input.lines?.find((l) => l.poLineId === line.id)?.qtyReceived ?? expected;
      await tx.update(poLines).set({ qtyDelivered: received }).where(eq(poLines.id, line.id));
      if (received < expected) {
        shortLines.push({ poLineId: line.id, description: line.description, expected, received });
        flags.push({
          code: "short_delivered",
          message: `Short-delivered: ${qtyLabel(expected - received, line.unit)} ${line.description} (${qtyLabel(
            received,
            line.unit,
          )} of ${qtyLabel(expected, line.unit)})`,
          poLineId: line.id,
          at: now.toISOString(),
        });
      }
      if (received > 0) {
        await tx
          .insert(stockLevels)
          .values({ orgId, outletId: order.outletId, itemId: line.itemId, onHand: received })
          .onConflictDoUpdate({
            target: [stockLevels.outletId, stockLevels.itemId],
            set: { onHand: sql`${stockLevels.onHand} + ${received}` },
          });
      }
    }

    const [delivery] = await tx
      .insert(deliveries)
      .values({
        orgId,
        poId: order.id,
        checkedBy: input.memberId,
        checkedAt: now,
        checklist: input.checklist,
        notes: input.notes ?? null,
      })
      .returning({ id: deliveries.id });

    await tx
      .update(purchaseOrders)
      .set({
        status: "checked",
        deliveredAt: order.deliveredAt ?? now,
        checkedAt: now,
        flags: [...order.flags, ...flags],
      })
      .where(eq(purchaseOrders.id, order.id));

    await audit(
      tx,
      orgId,
      { type: "user", memberId: input.memberId },
      "delivery.checked",
      {
        type: "purchase_order",
        id: order.id,
      },
      { deliveryId: delivery!.id, supplierId: supplier.id, shortLines, checklist: input.checklist },
    );

    return { deliveryId: delivery!.id, shortLines };
  });
}
