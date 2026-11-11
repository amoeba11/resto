/** Replaces the open insight feed. Dismissed findings stay dismissed. */
import { insights } from "@resto/db";
import { and, asc, eq, ne } from "drizzle-orm";
import { audit, logAgentAction } from "../audit";
import type { ServiceContext } from "../context";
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
