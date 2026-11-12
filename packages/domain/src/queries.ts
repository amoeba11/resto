/**
 * Read models for the API and screens: an order with everything the order page shows, invoices
 * with their match, the agent activity log and an audit trail per record.
 */
import {
  agentActions,
  auditLog,
  deliveries,
  invoiceLines,
  invoices,
  matches,
  outlets,
  poLines,
  purchaseOrders,
  supplierMessages,
  suppliers,
  teamMembers,
} from "@resto/db";
import { orderReference, type OrderStatus } from "@resto/shared";
import { and, asc, desc, eq, inArray, type SQL } from "drizzle-orm";
import { latestApprovalFor } from "./approvals";
import type { ServiceContext } from "./context";
import { notFound, DomainError } from "./errors";
import { explainLine } from "./ordering/need";

export async function listOrders(
  ctx: ServiceContext,
  filter: { outletId?: string; status?: OrderStatus[]; supplierId?: string } = {},
) {
  const where: SQL[] = [eq(purchaseOrders.orgId, ctx.orgId)];
  if (filter.outletId) where.push(eq(purchaseOrders.outletId, filter.outletId));
  if (filter.status?.length) where.push(inArray(purchaseOrders.status, filter.status));
  if (filter.supplierId) where.push(eq(purchaseOrders.supplierId, filter.supplierId));
  const rows = await ctx.db
    .select({ order: purchaseOrders, supplier: suppliers, outlet: outlets })
    .from(purchaseOrders)
    .innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId))
    .innerJoin(outlets, eq(outlets.id, purchaseOrders.outletId))
    .where(and(...where))
    .orderBy(desc(purchaseOrders.deliveryDate), desc(purchaseOrders.createdAt));
  return rows.map(({ order, supplier, outlet }) => ({
    ...order,
    reference: orderReference(order.id),
    supplierName: supplier.name,
    outletName: outlet.name,
  }));
}

export async function getOrder(ctx: ServiceContext, poId: string) {
  const [row] = await ctx.db
    .select({ order: purchaseOrders, supplier: suppliers, outlet: outlets })
    .from(purchaseOrders)
    .innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId))
    .innerJoin(outlets, eq(outlets.id, purchaseOrders.outletId))
    .where(and(eq(purchaseOrders.orgId, ctx.orgId), eq(purchaseOrders.id, poId)));
  if (!row) throw notFound("Order", poId);
  const subject = { type: "purchase_order", id: poId };
  const [lines, messages, checks, bills, approval, trail] = await Promise.all([
    ctx.db.select().from(poLines).where(eq(poLines.poId, poId)).orderBy(asc(poLines.description)),
    ctx.db
      .select()
      .from(supplierMessages)
      .where(eq(supplierMessages.poId, poId))
      .orderBy(asc(supplierMessages.createdAt)),
    ctx.db.select().from(deliveries).where(eq(deliveries.poId, poId)),
    ctx.db.select().from(invoices).where(eq(invoices.poId, poId)),
    latestApprovalFor(ctx.db, ctx.orgId, subject, "purchase_order"),
    auditTrail(ctx, subject),
  ]);
  return {
    ...row.order,
    reference: orderReference(poId),
    supplier: row.supplier,
    outlet: row.outlet,
    lines: lines.map((l) => ({
      ...l,
      why: l.explanation
        ? explainLine({ ...l, qty: l.qtySuggested, explanation: l.explanation })
        : null,
    })),
    messages,
    delivery: checks[0] ?? null,
    invoices: bills,
    approval,
    timeline: trail,
  };
}

export async function listInvoices(ctx: ServiceContext, outletId?: string | null) {
  const rows = await ctx.db
    .select({ invoice: invoices, supplier: suppliers, orderOutlet: purchaseOrders.outletId })
    .from(invoices)
    .innerJoin(suppliers, eq(suppliers.id, invoices.supplierId))
    .leftJoin(purchaseOrders, eq(purchaseOrders.id, invoices.poId))
    .where(eq(invoices.orgId, ctx.orgId))
    .orderBy(desc(invoices.createdAt));
  return rows
    .filter((row) => !outletId || row.orderOutlet === outletId)
    .map(({ invoice, supplier }) => ({ ...invoice, supplierName: supplier.name }));
}

export async function getInvoice(ctx: ServiceContext, invoiceId: string) {
  const [row] = await ctx.db
    .select({ invoice: invoices, supplier: suppliers })
    .from(invoices)
    .innerJoin(suppliers, eq(suppliers.id, invoices.supplierId))
    .where(and(eq(invoices.orgId, ctx.orgId), eq(invoices.id, invoiceId)));
  if (!row) throw notFound("Invoice", invoiceId);
  const subject = { type: "invoice", id: invoiceId };
  const [lines, matchRows, creditRequest, trail] = await Promise.all([
    ctx.db.select().from(invoiceLines).where(eq(invoiceLines.invoiceId, invoiceId)),
    ctx.db
      .select()
      .from(matches)
      .where(eq(matches.invoiceId, invoiceId))
      .orderBy(desc(matches.createdAt))
      .limit(1),
    latestApprovalFor(ctx.db, ctx.orgId, subject, "credit_request"),
    auditTrail(ctx, subject),
  ]);
  const orderLines = row.invoice.poId
    ? await ctx.db.select().from(poLines).where(eq(poLines.poId, row.invoice.poId))
    : [];
  return {
    ...row.invoice,
    supplier: row.supplier,
    lines: lines.map((l) => {
      const ordered = orderLines.find((o) => o.id === l.poLineId);
      return {
        ...l,
        agreedUnitPrice: ordered?.unitPrice ?? null,
        qtyOrdered: ordered?.qtyOrdered ?? null,
        qtyDelivered: ordered?.qtyDelivered ?? null,
      };
    }),
    match: matchRows[0] ?? null,
    creditRequest,
    timeline: trail,
  };
}

export async function listAgentActions(
  ctx: ServiceContext,
  filter: { agent?: string; limit?: number } = {},
) {
  const where: SQL[] = [eq(agentActions.orgId, ctx.orgId)];
  if (filter.agent)
    where.push(eq(agentActions.agent, filter.agent as (typeof agentActions.$inferSelect)["agent"]));
  return ctx.db
    .select()
    .from(agentActions)
    .where(and(...where))
    .orderBy(desc(agentActions.createdAt))
    .limit(filter.limit ?? 50);
}

export async function auditTrail(ctx: ServiceContext, subject: { type: string; id: string }) {
  return ctx.db
    .select()
    .from(auditLog)
    .where(
      and(
        eq(auditLog.orgId, ctx.orgId),
        eq(auditLog.subjectType, subject.type),
        eq(auditLog.subjectId, subject.id),
      ),
    )
    .orderBy(asc(auditLog.createdAt));
}

export async function workspace(ctx: ServiceContext) {
  const outletRows = await ctx.db.select().from(outlets).where(eq(outlets.orgId, ctx.orgId));
  const members = await ctx.db.select().from(teamMembers).where(eq(teamMembers.orgId, ctx.orgId));
  return {
    outlets: outletRows.map((outlet) => ({ id: outlet.id, name: outlet.name, address: outlet.address })),
    members: members.map((member) => ({
      id: member.id,
      name: member.name,
      email: member.email,
      role: member.role,
      outletId: member.outletId,
    })),
  };
}

/** Finance pages are owner-only. A manager or staff member gets a forbidden error, not a guessed P&L. */
export async function requireOwner(ctx: ServiceContext, memberId: string) {
  const [member] = await ctx.db
    .select()
    .from(teamMembers)
    .where(and(eq(teamMembers.orgId, ctx.orgId), eq(teamMembers.id, memberId)));
  if (!member) throw notFound("Team member", memberId);
  if (member.role !== "owner") {
    throw new DomainError("forbidden", `${member.name} can't open Finance. That page is owner-only.`);
  }
  return member;
}

/**
 * Owners can ask for any outlet. A manager or staff member is pinned to their own outlet,
 * including when the request says "all".
 */
export async function scopeOutlet(ctx: ServiceContext, memberId: string, requested?: string | null) {
  const [member] = await ctx.db
    .select()
    .from(teamMembers)
    .where(and(eq(teamMembers.orgId, ctx.orgId), eq(teamMembers.id, memberId)));
  if (!member) throw notFound("Team member", memberId);
  const ask = requested && requested !== "all" ? requested : null;
  if (member.role === "owner" || !member.outletId) return ask;
  if (ask && ask !== member.outletId) {
    throw new DomainError("forbidden", `${member.name} only covers their own outlet.`);
  }
  return member.outletId;
}
