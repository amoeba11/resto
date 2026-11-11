/**
 * What "Take action" does. Transfers wait for the owner. The other three apply when the owner clicks.
 * Suggesting a special only records a handoff; nothing is sent to a customer.
 */
import {
  approvals,
  items,
  outlets,
  poLines,
  purchaseOrders,
  stockLevels,
  supplierItems,
  suppliers,
  transfers,
  insights,
} from "@resto/db";
import { and, asc, eq } from "drizzle-orm";
import { audit, logAgentAction } from "../audit";
import { nowOf, type ServiceContext } from "../context";
import { addDays, isoDate } from "../dates";
import { DomainError, notFound } from "../errors";
import { round2 } from "../text";

export async function addItemsToNextOrder(
  ctx: ServiceContext,
  input: { outletId: string; lines: { itemId: string; qty: number }[] },
): Promise<string[]> {
  const summaries: string[] = [];
  for (const line of input.lines) {
    summaries.push(await addToNextOrder(ctx, input.outletId, line.itemId, { short: line.qty }));
  }
  return summaries;
}

export async function actOnInsight(
  ctx: ServiceContext,
  input: { insightId: string; memberId: string },
): Promise<{ summary: string; approvalId?: string }> {
  const [insight] = await ctx.db
    .select()
    .from(insights)
    .where(and(eq(insights.orgId, ctx.orgId), eq(insights.id, input.insightId)));
  if (!insight) throw notFound("Insight", input.insightId);
  if (insight.status === "dismissed") throw new DomainError("conflict", "That insight was dismissed");

  const evidence = insight.evidence ?? {};
  let summary: string;
  let approvalId: string | undefined;

  if (insight.action === "add_to_order") {
    summary = await addToNextOrder(ctx, insight.outletId, insight.itemId, evidence);
  } else if (insight.action === "lower_par") {
    summary = await lowerPar(ctx, insight.outletId, insight.itemId, evidence);
  } else if (insight.action === "transfer") {
    const result = await requestTransfer(ctx, insight.outletId, insight.itemId, evidence, input.memberId);
    summary = result.summary;
    approvalId = result.approvalId;
  } else {
    summary = await handoffSpecial(ctx, insight.outletId, insight.itemId, insight.headline, insight.impact);
  }

  await ctx.db
    .update(insights)
    .set({ status: "acted" })
    .where(eq(insights.id, insight.id));
  await audit(ctx.db, ctx.orgId, { type: "user", memberId: input.memberId }, `insights.${insight.action}`, {
    type: "insight",
    id: insight.id,
  }, { summary });
  return { summary, approvalId };
}

async function addToNextOrder(
  ctx: ServiceContext,
  outletId: string | null,
  itemId: string | null,
  evidence: Record<string, unknown>,
): Promise<string> {
  if (!outletId || !itemId) throw new DomainError("invalid_input", "This insight isn't tied to an item");
  const short = Number(evidence.short ?? evidence.gap ?? 1);
  const qty = short > 0 ? short : 1;
  const [item] = await ctx.db.select().from(items).where(eq(items.id, itemId));
  if (!item) throw notFound("Item", itemId);
  const [offer] = await ctx.db
    .select({ offer: supplierItems, supplier: suppliers })
    .from(supplierItems)
    .innerJoin(suppliers, eq(suppliers.id, supplierItems.supplierId))
    .where(and(eq(supplierItems.orgId, ctx.orgId), eq(supplierItems.itemId, itemId)))
    .orderBy(asc(supplierItems.rank));
  if (!offer) throw new DomainError("invalid_state", `${item.name} has no supplier to order from`);

  const today = isoDate(nowOf(ctx));
  const [existing] = await ctx.db
    .select()
    .from(purchaseOrders)
    .where(
      and(
        eq(purchaseOrders.orgId, ctx.orgId),
        eq(purchaseOrders.outletId, outletId),
        eq(purchaseOrders.supplierId, offer.supplier.id),
        eq(purchaseOrders.status, "drafted"),
      ),
    );
  const poId = existing?.id;
  const orderId =
    poId ??
    (
      await ctx.db
        .insert(purchaseOrders)
        .values({
          orgId: ctx.orgId,
          outletId,
          supplierId: offer.supplier.id,
          status: "drafted",
          deliveryDate: addDays(today, offer.supplier.leadTimeDays),
          draftedBy: "insights",
          reasoning: "Added from an inventory insight.",
        })
        .returning()
    )[0]!.id;

  const [line] = await ctx.db
    .select()
    .from(poLines)
    .where(and(eq(poLines.poId, orderId), eq(poLines.itemId, itemId)));
  if (line) {
    await ctx.db.update(poLines).set({ qtyOrdered: round2(line.qtyOrdered + qty) }).where(eq(poLines.id, line.id));
  } else {
    await ctx.db.insert(poLines).values({
      orgId: ctx.orgId,
      poId: orderId,
      itemId,
      description: item.name,
      unit: item.unit,
      qtySuggested: qty,
      qtyOrdered: qty,
      unitPrice: offer.offer.unitPrice,
    });
  }
  const lines = await ctx.db.select().from(poLines).where(eq(poLines.poId, orderId));
  const total = round2(lines.reduce((sum, row) => sum + round2(row.qtyOrdered * row.unitPrice), 0));
  await ctx.db.update(purchaseOrders).set({ total }).where(eq(purchaseOrders.id, orderId));
  return `Added ${qty} ${item.unit} ${item.name} to the ${offer.supplier.name} draft`;
}

async function lowerPar(
  ctx: ServiceContext,
  outletId: string | null,
  itemId: string | null,
  evidence: Record<string, unknown>,
): Promise<string> {
  const targetOutlet = outletId ?? (typeof evidence.outletId === "string" ? evidence.outletId : null);
  if (!targetOutlet || !itemId) throw new DomainError("invalid_input", "This insight isn't tied to an item");
  const [level] = await ctx.db
    .select()
    .from(stockLevels)
    .where(and(eq(stockLevels.outletId, targetOutlet), eq(stockLevels.itemId, itemId)));
  if (!level) throw notFound("Stock", itemId);
  const suggested = Number(evidence.suggestedPar);
  const next = Number.isFinite(suggested) && suggested >= 0 && suggested < level.par ? suggested : Math.max(0, round2(level.par * 0.9));
  await ctx.db.update(stockLevels).set({ par: next }).where(eq(stockLevels.id, level.id));
  const [item] = await ctx.db.select().from(items).where(eq(items.id, itemId));
  return `Lowered the par for ${item?.name ?? itemId} from ${level.par} to ${next}`;
}

async function requestTransfer(
  ctx: ServiceContext,
  fromOutletId: string | null,
  itemId: string | null,
  evidence: Record<string, unknown>,
  memberId: string,
): Promise<{ summary: string; approvalId: string }> {
  const toOutletId = typeof evidence.toOutletId === "string" ? evidence.toOutletId : null;
  const qty = Number(evidence.qty ?? evidence.surplus ?? 0);
  if (!fromOutletId || !toOutletId || !itemId || !(qty > 0)) {
    throw new DomainError("invalid_input", "This transfer is missing an outlet or a quantity");
  }
  const [item] = await ctx.db.select().from(items).where(eq(items.id, itemId));
  const names = await ctx.db.select().from(outlets).where(eq(outlets.orgId, ctx.orgId));
  const fromName = names.find((row) => row.id === fromOutletId)?.name ?? fromOutletId;
  const toName = names.find((row) => row.id === toOutletId)?.name ?? toOutletId;
  const [transfer] = await ctx.db
    .insert(transfers)
    .values({
      orgId: ctx.orgId,
      fromOutletId,
      toOutletId,
      itemId,
      qty,
      unit: item?.unit ?? "unit",
      status: "pending_approval",
      note: `Use it before it expires. ${qty} ${item?.unit ?? ""}`.trim(),
      requestedBy: memberId,
    })
    .returning();
  const [approval] = await ctx.db
    .insert(approvals)
    .values({
      orgId: ctx.orgId,
      outletId: fromOutletId,
      agent: "insights",
      kind: "transfer",
      title: `Transfer ${qty} ${item?.unit ?? ""} ${item?.name ?? "item"}`.replace(/\s+/g, " "),
      reason: `${fromName} → ${toName}. Nothing moves until you approve.`,
      value: round2(qty * (item?.unitCost ?? 0)),
      subjectType: "transfer",
      subjectId: transfer!.id,
      payload: { fromOutletId, toOutletId, itemId, qty },
    })
    .returning();
  return {
    summary: `Asked you to approve moving ${qty} ${item?.unit ?? ""} ${item?.name ?? ""} to ${toName}`.trim(),
    approvalId: approval!.id,
  };
}

async function handoffSpecial(
  ctx: ServiceContext,
  outletId: string | null,
  itemId: string | null,
  headline: string,
  impact: number,
): Promise<string> {
  await logAgentAction(ctx.db, ctx.orgId, {
    agent: "insights",
    kind: "suggest_special",
    status: "done",
    outletId,
    summary: `Handed to Promotions: ${headline}`,
    subject: itemId ? { type: "item", id: itemId } : undefined,
    outcome: { impact, itemId, outletId },
  });
  return "Handed to the Promotions agent to draft a special. Nothing is sent yet.";
}

/** Moves stock once the owner approves. Called from the approval decision. */
export async function completeTransfer(db: ServiceContext["db"], orgId: string, transferId: string): Promise<void> {
  const [transfer] = await db
    .select()
    .from(transfers)
    .where(and(eq(transfers.orgId, orgId), eq(transfers.id, transferId)));
  if (!transfer || transfer.status === "completed") return;
  await move(db, transfer.fromOutletId, transfer.itemId, -transfer.qty);
  await move(db, transfer.toOutletId, transfer.itemId, transfer.qty);
  await db
    .update(transfers)
    .set({ status: "completed", completedAt: new Date() })
    .where(eq(transfers.id, transfer.id));
}

export async function reverseTransfer(db: ServiceContext["db"], orgId: string, transferId: string): Promise<void> {
  const [transfer] = await db
    .select()
    .from(transfers)
    .where(and(eq(transfers.orgId, orgId), eq(transfers.id, transferId)));
  if (!transfer || transfer.status !== "completed") return;
  await move(db, transfer.fromOutletId, transfer.itemId, transfer.qty);
  await move(db, transfer.toOutletId, transfer.itemId, -transfer.qty);
  await db.update(transfers).set({ status: "pending_approval", completedAt: null }).where(eq(transfers.id, transfer.id));
}

async function move(db: ServiceContext["db"], outletId: string, itemId: string, delta: number): Promise<void> {
  const [level] = await db
    .select()
    .from(stockLevels)
    .where(and(eq(stockLevels.outletId, outletId), eq(stockLevels.itemId, itemId)));
  if (!level) return;
  await db
    .update(stockLevels)
    .set({ onHand: round2(Math.max(0, level.onHand + delta)) })
    .where(eq(stockLevels.id, level.id));
}
