/**
 * The owner approval step: Approve, Edit or Skip, and Undo within five minutes.
 *
 * Nothing an approval unlocks leaves Resto until the undo window has closed; `sendGate` in
 * @resto/guardrails enforces that at send time.
 */
import { approvals, campaigns, invoices, menuItems, poLines, purchaseOrders, teamMembers, transfers, type Db } from "@resto/db";
import {
  UNDO_WINDOW_MS,
  type ApprovalDecision,
  type ApprovalKind,
  type ApprovalStatus,
} from "@resto/shared";
import { and, desc, eq, gte, inArray, type SQL } from "drizzle-orm";
import { audit } from "./audit";
import { completeTransfer, reverseTransfer } from "./insights/actions";
import { nowOf, type ServiceContext } from "./context";
import { DomainError, invariant, notFound } from "./errors";
import { round2 } from "./text";

export type ApprovalRow = typeof approvals.$inferSelect;

/** Kinds that touch money owed or prices, which only the owner decides ("Finance is owner-only"). */
const OWNER_ONLY: ApprovalKind[] = ["credit_request", "price_change", "menu_price", "new_supplier", "transfer"];

export type PurchaseOrderEdits = { lines: { poLineId: string; qty: number }[] };
export type CreditRequestEdits = { message?: string };

async function loadMember(ctx: ServiceContext, memberId: string) {
  const [member] = await ctx.db
    .select()
    .from(teamMembers)
    .where(and(eq(teamMembers.orgId, ctx.orgId), eq(teamMembers.id, memberId)));
  if (!member) throw notFound("Team member", memberId);
  return member;
}

export function canDecide(
  member: { role: string; outletId: string | null },
  approval: Pick<ApprovalRow, "kind" | "outletId">,
): boolean {
  if (member.role === "owner") return true;
  if (member.role !== "manager") return false;
  if (OWNER_ONLY.includes(approval.kind)) return false;
  return approval.outletId !== null && approval.outletId === member.outletId;
}

export async function decideApproval(
  ctx: ServiceContext,
  input: {
    approvalId: string;
    decision: ApprovalDecision;
    memberId: string;
    edits?: PurchaseOrderEdits | CreditRequestEdits;
  },
): Promise<ApprovalRow> {
  const member = await loadMember(ctx, input.memberId);
  const now = nowOf(ctx);

  return ctx.db.transaction(async (tx) => {
    const [approval] = await tx
      .select()
      .from(approvals)
      .where(and(eq(approvals.orgId, ctx.orgId), eq(approvals.id, input.approvalId)));
    if (!approval) throw notFound("Approval", input.approvalId);
    invariant(approval.status === "pending", "conflict", `Already ${approval.status}`);
    if (!canDecide(member, approval)) {
      throw new DomainError(
        "forbidden",
        `${member.name} can't decide ${approval.kind.replace("_", " ")} approvals`,
      );
    }

    const status: ApprovalStatus =
      input.decision === "approve" ? "approved" : input.decision === "skip" ? "skipped" : "edited";
    let editsRecord: unknown = null;

    if (input.decision === "edit") {
      invariant(input.edits, "invalid_input", "Edit needs the changes to apply");
      if (approval.kind === "purchase_order") {
        editsRecord = await applyOrderEdits(
          tx,
          approval.subjectId,
          input.edits as PurchaseOrderEdits,
        );
      } else {
        editsRecord = input.edits;
      }
    }

    if (approval.kind === "purchase_order" && status !== "skipped") {
      const [order] = await tx
        .select()
        .from(purchaseOrders)
        .where(eq(purchaseOrders.id, approval.subjectId));
      invariant(
        order?.status === "drafted",
        "invalid_state",
        `Order is ${order?.status ?? "missing"}`,
      );
      await tx
        .update(purchaseOrders)
        .set({ status: "approved", approvedAt: now })
        .where(eq(purchaseOrders.id, approval.subjectId));
    }

    if (approval.kind === "transfer") {
      if (status === "approved") await completeTransfer(tx, ctx.orgId, approval.subjectId);
      if (status === "skipped") {
        await tx
          .update(transfers)
          .set({ status: "cancelled" })
          .where(eq(transfers.id, approval.subjectId));
      }
    }

    if (approval.kind === "campaign") {
      await tx
        .update(campaigns)
        .set({ status: status === "skipped" ? "skipped" : "approved" })
        .where(eq(campaigns.id, approval.subjectId));
    }

    if (approval.kind === "menu_price" && status === "approved") {
      const next = Number((approval.payload as { to?: number }).to);
      invariant(Number.isFinite(next) && next > 0, "invalid_state", "The menu price approval has no price");
      await tx.update(menuItems).set({ price: next }).where(eq(menuItems.id, approval.subjectId));
    }

    const [updated] = await tx
      .update(approvals)
      .set({
        status,
        decidedAt: now,
        decidedBy: member.id,
        edits: editsRecord,
        undoUntil: new Date(now.getTime() + UNDO_WINDOW_MS),
      })
      .where(eq(approvals.id, approval.id))
      .returning();

    await audit(
      tx,
      ctx.orgId,
      { type: "user", memberId: member.id },
      `approval.${status}`,
      {
        type: approval.subjectType,
        id: approval.subjectId,
      },
      { approvalId: approval.id, kind: approval.kind, edits: editsRecord },
    );
    return updated!;
  });
}

async function applyOrderEdits(tx: Db, poId: string, edits: PurchaseOrderEdits) {
  const lines = await tx.select().from(poLines).where(eq(poLines.poId, poId));
  const changes: { poLineId: string; from: number; to: number }[] = [];
  for (const edit of edits.lines) {
    const line = lines.find((l) => l.id === edit.poLineId);
    invariant(line, "invalid_input", `Line ${edit.poLineId} is not on this order`);
    invariant(
      Number.isFinite(edit.qty) && edit.qty >= 0,
      "invalid_input",
      "Quantities must be zero or more",
    );
    if (edit.qty === line.qtyOrdered) continue;
    changes.push({ poLineId: line.id, from: line.qtyOrdered, to: edit.qty });
    await tx.update(poLines).set({ qtyOrdered: edit.qty }).where(eq(poLines.id, line.id));
  }
  const updated = await tx.select().from(poLines).where(eq(poLines.poId, poId));
  const total = round2(updated.reduce((s, l) => s + round2(l.qtyOrdered * l.unitPrice), 0));
  invariant(total > 0, "invalid_input", "An order needs at least one line with a quantity");
  await tx.update(purchaseOrders).set({ total }).where(eq(purchaseOrders.id, poId));
  return { lines: changes, total };
}

/** Puts a decision back to pending while the undo window is open, reversing its effects. */
export async function undoApproval(
  ctx: ServiceContext,
  input: { approvalId: string; memberId: string },
): Promise<ApprovalRow> {
  const member = await loadMember(ctx, input.memberId);
  const now = nowOf(ctx);
  return ctx.db.transaction(async (tx) => {
    const [approval] = await tx
      .select()
      .from(approvals)
      .where(and(eq(approvals.orgId, ctx.orgId), eq(approvals.id, input.approvalId)));
    if (!approval) throw notFound("Approval", input.approvalId);
    invariant(approval.status !== "pending", "conflict", "Nothing to undo");
    invariant(
      approval.undoUntil && approval.undoUntil.getTime() > now.getTime(),
      "conflict",
      "The five-minute undo window has closed",
    );
    if (!canDecide(member, approval))
      throw new DomainError("forbidden", `${member.name} can't undo this decision`);

    if (approval.kind === "purchase_order") {
      const [order] = await tx
        .select()
        .from(purchaseOrders)
        .where(eq(purchaseOrders.id, approval.subjectId));
      invariant(
        order && ["drafted", "approved"].includes(order.status),
        "conflict",
        "The order has already gone out",
      );
      const edits = approval.edits as { lines?: { poLineId: string; from: number }[] } | null;
      for (const change of edits?.lines ?? []) {
        await tx
          .update(poLines)
          .set({ qtyOrdered: change.from })
          .where(eq(poLines.id, change.poLineId));
      }
      const lines = await tx.select().from(poLines).where(eq(poLines.poId, approval.subjectId));
      const total = round2(lines.reduce((s, l) => s + round2(l.qtyOrdered * l.unitPrice), 0));
      await tx
        .update(purchaseOrders)
        .set({ status: "drafted", approvedAt: null, total })
        .where(eq(purchaseOrders.id, approval.subjectId));
    }
    if (approval.kind === "credit_request") {
      const [invoice] = await tx.select().from(invoices).where(eq(invoices.id, approval.subjectId));
      invariant(
        invoice?.status !== "credit_requested",
        "conflict",
        "The credit request has already gone out",
      );
    }
    if (approval.kind === "transfer" && approval.status === "approved") {
      await reverseTransfer(tx, ctx.orgId, approval.subjectId);
    }
    if (approval.kind === "menu_price" && approval.status === "approved") {
      const previous = Number((approval.payload as { from?: number }).from);
      invariant(Number.isFinite(previous) && previous > 0, "invalid_state", "The old menu price was not stored");
      await tx.update(menuItems).set({ price: previous }).where(eq(menuItems.id, approval.subjectId));
    }

    const [updated] = await tx
      .update(approvals)
      .set({ status: "pending", decidedAt: null, decidedBy: null, edits: null, undoUntil: null })
      .where(eq(approvals.id, approval.id))
      .returning();
    await audit(
      tx,
      ctx.orgId,
      { type: "user", memberId: member.id },
      "approval.undone",
      {
        type: approval.subjectType,
        id: approval.subjectId,
      },
      { approvalId: approval.id, previousStatus: approval.status },
    );
    return updated!;
  });
}

export type ApprovalFilter = {
  status?: ApprovalStatus | ApprovalStatus[];
  agent?: string;
  kind?: ApprovalKind;
  outletId?: string;
  minValue?: number;
  /** Only rows decided since this time (for "history"). */
  decidedSince?: Date;
};

export async function listApprovals(
  ctx: ServiceContext,
  filter: ApprovalFilter = {},
): Promise<ApprovalRow[]> {
  const where: SQL[] = [eq(approvals.orgId, ctx.orgId)];
  if (filter.status) where.push(inArray(approvals.status, [filter.status].flat()));
  if (filter.agent) where.push(eq(approvals.agent, filter.agent as ApprovalRow["agent"]));
  if (filter.kind) where.push(eq(approvals.kind, filter.kind));
  if (filter.outletId) where.push(eq(approvals.outletId, filter.outletId));
  if (filter.minValue !== undefined) where.push(gte(approvals.value, filter.minValue));
  if (filter.decidedSince) where.push(gte(approvals.decidedAt, filter.decidedSince));
  return ctx.db
    .select()
    .from(approvals)
    .where(and(...where))
    .orderBy(desc(approvals.requestedAt));
}

export async function latestApprovalFor(
  db: Db,
  orgId: string,
  subject: { type: string; id: string },
  kind: ApprovalKind,
): Promise<ApprovalRow | null> {
  const [row] = await db
    .select()
    .from(approvals)
    .where(
      and(
        eq(approvals.orgId, orgId),
        eq(approvals.subjectType, subject.type),
        eq(approvals.subjectId, subject.id),
        eq(approvals.kind, kind),
      ),
    )
    .orderBy(desc(approvals.requestedAt))
    .limit(1);
  return row ?? null;
}
