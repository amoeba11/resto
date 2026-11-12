"use client";

import { useResto } from "@/components/resto-provider";
import { useInsightAction, useInsights, useRunInsights, TONE, type LiveInsight } from "@/lib/api";

import { InsightsPage } from "@/screens/planning";

const chip = (row: LiveInsight) => ({
  id: row.id,
  type: row.typeLabel,
  tone: TONE[row.typeLabel] ?? "blue",
  headline: row.headline,
  detail: row.detail,
  chart: row.chart?.length ? row.chart : [row.impact],
  action: row.action,
  outletId: row.outletId,
});

export default function InsightsPageRoute() {
  const s = useResto();
  const insights = useInsights(s.selectedOutlet);
  const run = useRunInsights();
  const act = useInsightAction();
  return (
    <InsightsPage
      navigate={s.navigate}
      showToast={s.showToast}
      openPanel={s.setPanel}
      selectedOutlet={s.selectedOutlet}
      feed={(insights.data ?? []).map(chip)}
      running={run.isPending}
      onRun={() =>
        void run.mutate(undefined, {
          onSuccess: (result) =>
            s.showToast(
              result.mode === "queued"
                ? "Insights agent queued"
                : `Insights updated${result.count != null ? ` · ${result.count} findings` : ""}`,
            ),
          onError: (error) => s.showToast(error.message),
        })
      }
      onDismiss={(id) => void act.mutate({ id, action: "dismiss" })}
      onFeedback={(id, useful) =>
        void act.mutate(
          { id, action: useful ? "up" : "down" },
          { onError: (error) => s.showToast(error.message) },
        )
      }
      onAct={(id) =>
        void act.mutate(
          { id, action: "act" },
          {
            onSuccess: (result) => s.showToast(result.summary ?? "Done"),
            onError: (error) => s.showToast(error.message),
          },
        )
      }
    />
  );
}
