/**
 * 5.6 (first half) Take in an invoice that has been read from a photo, PDF or email, link it to
 * the supplier and the order it bills, and link each bill line to an order line.
 */
import { invoiceLines, invoices, poLines, purchaseOrders, suppliers } from "@resto/db";
import type { InvoiceExtraction, InvoiceSource } from "@resto/shared";
import { and, desc, eq, inArray } from "drizzle-orm";
import { audit } from "../audit";
import { ORDERING_AGENT, type ServiceContext } from "../context";
import { DomainError } from "../errors";
import { bestMatch, nameScore, round2 } from "../text";

export type IngestInvoiceInput = {
  extraction: InvoiceExtraction;
  source: InvoiceSource;
  /** "claude-haiku-5-5", "fallback-text", "manual", ... */
  extractor: string;
  supplierId?: string;
  poId?: string;
  fileUrl?: string;
};

export async function ingestInvoice(ctx: ServiceContext, input: IngestInvoiceInput) {
  const { db, orgId } = ctx;
  const x = input.extraction;

  let order: typeof purchaseOrders.$inferSelect | null = null;
  if (input.poId) {
    const [found] = await db
      .select()
      .from(purchaseOrders)
      .where(and(eq(purchaseOrders.orgId, orgId), eq(purchaseOrders.id, input.poId)));
    if (!found) throw new DomainError("not_found", `Order ${input.poId} not found`);
    order = found;
  }

  const supplierId =
    input.supplierId ?? order?.supplierId ?? (await guessSupplier(ctx, x.supplierName));
  if (!supplierId) {
    throw new DomainError(
      "invalid_input",
      `Couldn't tell which supplier this invoice is from${x.supplierName ? ` ("${x.supplierName}")` : ""}`,
    );
  }

  if (!order) order = await guessOrder(ctx, supplierId, x.poReference);

  return db.transaction(async (tx) => {
    const [invoice] = await tx
      .insert(invoices)
      .values({
        orgId,
        supplierId,
        poId: order?.id ?? null,
        number: x.number,
        invoiceDate: x.date && /^\d{4}-\d{2}-\d{2}$/.test(x.date) ? x.date : null,
        total: round2(x.total),
        source: input.source,
        fileUrl: input.fileUrl ?? null,
        status: "extracted",
        extraction: { ...x, extractor: input.extractor },
      })
      .returning();

    const orderLines = order
      ? await tx.select().from(poLines).where(eq(poLines.poId, order.id))
      : [];
    const used = new Set<string>();
    if (x.lines.length) {
      await tx.insert(invoiceLines).values(
        x.lines.map((line) => {
          const candidates = orderLines.filter((l) => !used.has(l.id));
          const match = bestMatch(line.description, candidates, (l) => l.description);
          if (match) used.add(match.id);
          return {
            orgId,
            invoiceId: invoice!.id,
            poLineId: match?.id ?? null,
            description: line.description,
            qty: line.qty,
            unitPrice: line.unitPrice,
            amount: round2(line.amount),
          };
        }),
      );
    }

    await audit(
      tx,
      orgId,
      ORDERING_AGENT,
      "invoice.extracted",
      { type: "invoice", id: invoice!.id },
      {
        extractor: input.extractor,
        source: input.source,
        poId: order?.id ?? null,
        lines: x.lines.length,
        total: x.total,
      },
    );
    return invoice!;
  });
}

async function guessSupplier(ctx: ServiceContext, name: string | null): Promise<string | null> {
  if (!name) return null;
  const all = await ctx.db.select().from(suppliers).where(eq(suppliers.orgId, ctx.orgId));
  const best = bestMatch(name, all, (s) => s.name, 0.5);
  return best && nameScore(name, best.name) >= 0.5 ? best.id : null;
}

/** By printed reference first, else the supplier's most recent delivered order not yet invoiced. */
async function guessOrder(ctx: ServiceContext, supplierId: string, reference: string | null) {
  const candidates = await ctx.db
    .select()
    .from(purchaseOrders)
    .where(
      and(
        eq(purchaseOrders.orgId, ctx.orgId),
        eq(purchaseOrders.supplierId, supplierId),
        inArray(purchaseOrders.status, [
          "sent",
          "confirmed",
          "out_for_delivery",
          "delivered",
          "checked",
        ]),
      ),
    )
    .orderBy(desc(purchaseOrders.checkedAt), desc(purchaseOrders.sentAt));
  const ref = reference?.match(/PO-([A-Z0-9]{6})/i)?.[1]?.toLowerCase();
  if (ref) {
    const byRef = candidates.find((o) => o.id.replace(/^po_/, "").startsWith(ref));
    if (byRef) return byRef;
  }
  const invoiced = candidates.length
    ? await ctx.db
        .select({ poId: invoices.poId })
        .from(invoices)
        .where(
          inArray(
            invoices.poId,
            candidates.map((c) => c.id),
          ),
        )
    : [];
  const invoicedIds = new Set(invoiced.map((i) => i.poId));
  return candidates.find((c) => !invoicedIds.has(c.id)) ?? null;
}
