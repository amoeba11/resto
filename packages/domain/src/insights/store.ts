/** Replaces the open insight feed. Dismissed findings stay dismissed. */
import { insights } from "@resto/db";
import { and, asc, eq, ne } from "drizzle-orm";
import { audit, logAgentAction } from "../audit";
import type { ServiceContext } from "../context";
import { DomainError, notFound } from "../errors";
import type { InsightDraft } from "./detect";

export async function saveInsights(ctx: ServiceContext, drafts: InsightDraft[]): Promise<number> {
  const { db, orgId } = ctx;
  const existing = await db.select().from(insights).where(eq(insights.orgId, orgId));
  const dismissed = new Set(existing.filter((row) => row.status === "dismissed").map((row) => row.id));
  await db.delete(insights).where(and(eq(insights.orgId, orgId), ne(insights.status, "dismissed")));
  const fresh = drafts.filter((draft) => !dismissed.has(draft.id));
  if (fresh.length) {
    await db.insert(insights).values(
      fresh.map((draft, index) => ({
        id: draft.id,
        orgId,
        outletId: draft.outletId,
        itemId: draft.itemId,
        kind: draft.kind,
        typeLabel: draft.typeLabel,
        headline: draft.headline,
        detail: draft.detail,
        evidence: draft.evidence,
        impact: draft.impact,
        action: draft.action,
        actionLabel: draft.actionLabel,
        chart: draft.chart,
        status: "open" as const,
        rank: index,
      })),
    );
  }
  await logAgentAction(db, orgId, {
    agent: "insights",
    kind: "insights_run",
    status: "done",
    summary: `Wrote ${fresh.length} insight${fresh.length === 1 ? "" : "s"} from inventory, sales and waste.`,
    outcome: { count: fresh.length },
  });
  await audit(db, orgId, { type: "agent", agent: "insights" }, "insights.run", { type: "insights", id: orgId }, {
    count: fresh.length,
  });
  return fresh.length;
}

export async function loadInsight(ctx: ServiceContext, id: string) {
  const [row] = await ctx.db
    .select()
    .from(insights)
    .where(and(eq(insights.orgId, ctx.orgId), eq(insights.id, id)));
  if (!row) throw notFound("Insight", id);
  return row;
}

export async function listInsights(ctx: ServiceContext, outletId?: string | null) {
  const rows = await ctx.db
    .select()
    .from(insights)
    .where(eq(insights.orgId, ctx.orgId))
    .orderBy(asc(insights.rank));
  return rows.filter(
    (row) => row.status !== "dismissed" && (outletId == null || outletId === "all" || row.outletId == null || row.outletId === outletId),
  );
}

export async function dismissInsight(ctx: ServiceContext, id: string): Promise<void> {
  const [row] = await ctx.db
    .update(insights)
    .set({ status: "dismissed" })
    .where(and(eq(insights.orgId, ctx.orgId), eq(insights.id, id)))
    .returning();
  if (!row) return;
  await audit(ctx.db, ctx.orgId, { type: "user", memberId: "owner" }, "insights.dismiss", { type: "insight", id }, {});
}

/** Records whether the finding was useful. The numbers and the open status stay as they are. */
export async function feedbackInsight(ctx: ServiceContext, id: string, memberId: string, useful: boolean) {
  const row = await loadInsight(ctx, id);
  if (row.status === "dismissed") throw new DomainError("conflict", "That insight was dismissed");
  await audit(
    ctx.db,
    ctx.orgId,
    { type: "user", memberId },
    "insights.feedback",
    { type: "insight", id },
    { useful },
  );
  return { id, status: row.status, useful };
}
