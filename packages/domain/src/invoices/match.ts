/**
 * 5.6 (second half) 3-way match of order, delivery check and invoice.
 *
 * For each bill line we should pay for no more than was delivered, at no more than the agreed
 * price (or the quoted price, if the owner accepted a price rise). Anything above that is a
 * discrepancy with the credit it is worth.
 */
import {
  approvals,
  invoiceLines,
  invoices,
  matches,
  poLines,
  purchaseOrders,
  suppliers,
  type MatchDiscrepancy,
} from "@resto/db";
import { and, eq, inArray } from "drizzle-orm";
import { audit, logAgentAction } from "../audit";
import { ORDERING_AGENT, type ServiceContext } from "../context";
import { invariant, notFound } from "../errors";
import { qtyLabel, round2, usd } from "../text";

/** Rounding slack per line before a price difference counts. */
const PRICE_TOLERANCE = 0.01;

export type MatchResult =
  | { result: "waiting_for_delivery_check"; invoiceId: string }
  | { result: "no_order"; invoiceId: string }
  | {
      result: "matched" | "mismatch";
      invoiceId: string;
      matchId: string;
      discrepancies: MatchDiscrepancy[];
      creditAmount: number;
    };

export async function matchInvoice(ctx: ServiceContext, invoiceId: string): Promise<MatchResult> {
  const { db, orgId } = ctx;
  const [invoice] = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.orgId, orgId), eq(invoices.id, invoiceId)));
  if (!invoice) throw notFound("Invoice", invoiceId);
  invariant(
    ["extracted", "matched", "mismatch"].includes(invoice.status),
    "invalid_state",
    `Invoice is ${invoice.status}`,
  );

  const billLines = await db
    .select()
    .from(invoiceLines)
    .where(eq(invoiceLines.invoiceId, invoice.id));
  const discrepancies: MatchDiscrepancy[] = [];
  const subject = { type: "invoice", id: invoice.id };

  if (!invoice.poId) {
    // Nothing to match against: the owner links it to an order (or rejects it) by hand.
    await db.transaction(async (tx) => {
      await tx.update(invoices).set({ status: "mismatch" }).where(eq(invoices.id, invoice.id));
      await audit(tx, orgId, ORDERING_AGENT, "invoice.no_order", subject, {});
    });
    return { result: "no_order", invoiceId: invoice.id };
  }

  const [order] = await db.select().from(purchaseOrders).where(eq(purchaseOrders.id, invoice.poId));
  if (!order) throw notFound("Order", invoice.poId);
  // A 3-way match needs the delivery check; until then the invoice waits.
  if (order.status !== "checked")
    return { result: "waiting_for_delivery_check", invoiceId: invoice.id };

  const orderLines = await db.select().from(poLines).where(eq(poLines.poId, order.id));
  const accepted = await db
    .select()
    .from(approvals)
    .where(
      and(
        eq(approvals.subjectType, "purchase_order"),
        eq(approvals.subjectId, order.id),
        eq(approvals.kind, "price_change"),
        inArray(approvals.status, ["approved", "edited"]),
      ),
    );
  const acceptedQuote = new Set(
    accepted.flatMap((a) =>
      ((a.payload.lines as { poLineId: string }[] | undefined) ?? []).map((l) => l.poLineId),
    ),
  );

  for (const bill of billLines) {
    const line = orderLines.find((l) => l.id === bill.poLineId);
    if (!line) {
      discrepancies.push({
        code: "not_ordered",
        message: `${bill.description} was not on the order (${usd(bill.amount)})`,
        invoiceLineId: bill.id,
        creditDue: round2(bill.amount),
      });
      continue;
    }
    const agreed =
      acceptedQuote.has(line.id) && line.confirmedUnitPrice !== null
        ? line.confirmedUnitPrice
        : line.unitPrice;
    const delivered = line.qtyDelivered ?? 0;
    const payableQty = Math.min(bill.qty, delivered);
    const payablePrice = Math.min(bill.unitPrice, agreed);

    if (bill.qty > delivered) {
      discrepancies.push({
        code: "qty_over_delivered",
        message: `Billed ${qtyLabel(bill.qty, line.unit)} ${line.description}, ${qtyLabel(delivered, line.unit)} delivered`,
        poLineId: line.id,
        invoiceLineId: bill.id,
        creditDue: round2((bill.qty - delivered) * payablePrice),
      });
    }
    if (bill.unitPrice > agreed + PRICE_TOLERANCE) {
      discrepancies.push({
        code: "price_over",
        message: `${line.description} billed at ${usd(bill.unitPrice)}, agreed ${usd(agreed)}`,
        poLineId: line.id,
        invoiceLineId: bill.id,
        creditDue: round2(payableQty * (bill.unitPrice - agreed)),
      });
    }
  }

  const linesTotal = round2(billLines.reduce((s, l) => s + l.amount, 0));
  if (invoice.total - linesTotal > PRICE_TOLERANCE) {
    discrepancies.push({
      code: "total_mismatch",
      message: `Invoice total ${usd(invoice.total)} is more than its lines add up to (${usd(linesTotal)})`,
      creditDue: round2(invoice.total - linesTotal),
    });
  }

  const credit = round2(discrepancies.reduce((s, d) => s + d.creditDue, 0));
  return save(discrepancies.length && credit > 0 ? "mismatch" : "matched", order);

  async function save(
    result: "matched" | "mismatch",
    linkedOrder: typeof purchaseOrders.$inferSelect,
  ): Promise<MatchResult> {
    const creditAmount = round2(discrepancies.reduce((s, d) => s + d.creditDue, 0));
    const [supplier] = await db
      .select()
      .from(suppliers)
      .where(eq(suppliers.id, invoice!.supplierId));
    const label = [supplier?.name ?? "Supplier", "invoice", invoice!.number]
      .filter(Boolean)
      .join(" ");
    return db.transaction(async (tx) => {
      // Re-matching replaces the previous result rather than adding a second one.
      await tx.delete(matches).where(eq(matches.invoiceId, invoice!.id));
      const [match] = await tx
        .insert(matches)
        .values({
          orgId,
          invoiceId: invoice!.id,
          poId: linkedOrder.id,
          result,
          discrepancies,
          creditAmount,
        })
        .returning({ id: matches.id });
      await tx.update(invoices).set({ status: result }).where(eq(invoices.id, invoice!.id));
      await logAgentAction(tx, orgId, {
        agent: "ordering",
        kind: "match_invoice",
        status: "done",
        outletId: linkedOrder.outletId,
        summary:
          result === "matched"
            ? `Matched ${label} to the order and delivery`
            : `${label} doesn't match: ${usd(creditAmount)} to claim back`,
        subject,
        outcome: { result, discrepancies, creditAmount },
      });
      await audit(tx, orgId, ORDERING_AGENT, `invoice.${result}`, subject, {
        matchId: match!.id,
        poId: linkedOrder.id,
        creditAmount,
        discrepancies: discrepancies.map((d) => d.code),
      });
      return { result, invoiceId: invoice!.id, matchId: match!.id, discrepancies, creditAmount };
    });
  }
}
