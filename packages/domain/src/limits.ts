import { agentLimits, type Db } from "@resto/db";
import { resolveLimits, type OrderingLimits } from "@resto/guardrails";
import { and, eq } from "drizzle-orm";

export async function loadOrderingLimits(
  db: Db,
  orgId: string,
  outletId: string,
): Promise<OrderingLimits> {
  const rows = await db
    .select()
    .from(agentLimits)
    .where(and(eq(agentLimits.orgId, orgId), eq(agentLimits.agent, "ordering")));
  return resolveLimits(
    rows.map((r) => ({
      outletId: r.outletId,
      enabled: r.enabled,
      spendCapPerOrder: r.spendCapPerOrder,
      weeklySpendCap: r.weeklySpendCap,
      priceRiseThresholdPct: r.priceRiseThresholdPct,
      // An outlet row with an empty list inherits the organisation's list rather than blocking every supplier.
      approvedSupplierIds:
        r.outletId && r.approvedSupplierIds.length === 0 ? undefined : r.approvedSupplierIds,
    })),
    outletId,
  );
}
