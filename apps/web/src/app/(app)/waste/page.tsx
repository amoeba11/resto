"use client";

import { wasteLogs as fixtureLogs } from "@resto/shared/fixtures";
import { useResto } from "@/components/resto-provider";
import { useInsights, useInsightAction, useWasteReport } from "@/lib/api";
import { day } from "@/lib/format";
import { WastePage } from "@/screens/stock";

export default function WastePageRoute() {
  const s = useResto();
  const waste = useWasteReport();
  const insights = useInsights(s.selectedOutlet);
  const act = useInsightAction();
  const logs = (waste.data?.logs ?? []).map(
    (log): (typeof fixtureLogs)[number] => ({
      id: log.id,
      item: log.item,
      qty: `${log.qty} ${log.unit}`,
      reason: log.reason,
      outlet: log.outletId,
      loggedBy: "Staff",
      value: log.cost,
      date: day(log.loggedAt.slice(0, 10)),
    }),
  );
  const risk = (insights.data ?? [])
    .filter((row) => row.kind === "expiring" || row.kind === "waste")
    .map(
      (row): [string, string, string, string, string, string] => [
        row.headline.split(" at ")[0] ?? row.headline,
        row.kind === "expiring" ? `${String(row.evidence.daysLeft ?? "")} days` : "This week",
        `$${Math.round(row.impact)}`,
        row.actionLabel,
        row.outletId ?? "all",
        row.id,
      ],
    );
  const top = (insights.data ?? []).find((row) => row.kind === "waste" || row.kind === "expiring");
  return (
    <WastePage
      logs={logs.length ? logs : s.wasteLogs}
      breakdown={waste.data?.breakdown}
      approvals={s.approvals}
      setApprovals={s.setApprovals}
      showToast={s.showToast}
      openPanel={s.setPanel}
      selectedOutlet={s.selectedOutlet}
      riskItems={risk.length ? risk : undefined}
      callout={top?.detail}
      onAct={(id) => act.mutateAsync({ id, action: "act" }).then((result) => result.summary ?? "Action sent")}
    />
  );
}
