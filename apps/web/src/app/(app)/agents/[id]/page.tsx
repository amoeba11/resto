"use client";

import { useParams } from "next/navigation";
import { useResto } from "@/components/resto-provider";
import { AgentSettingsPage } from "@/screens/system";
import { useAgentSettings, useSaveAgentSettings } from "@/lib/api";

export default function AgentSettingsPageRoute() {
  const s = useResto();
  const { id } = useParams<{ id: string }>();
  const settings = useAgentSettings();
  const save = useSaveAgentSettings();
  const limit = settings.data?.limits.find((row) => row.agent === id);
  const activity = (settings.data?.activity ?? []).filter((row) => row.agent === id);
  return (
    <AgentSettingsPage
      id={id}
      records={s.agentRecords}
      setRecords={s.setAgentRecords}
      showToast={s.showToast}
      openPanel={s.setPanel}
      live={
        limit
          ? {
              enabled: limit.enabled,
              spendCapPerOrder: limit.spendCapPerOrder,
              messageCapPerWeek: limit.messageCapPerWeek,
              priceRiseThresholdPct: limit.priceRiseThresholdPct,
              activity,
            }
          : undefined
      }
      onSave={(input) =>
        save.mutate(
          { agent: id, ...input },
          {
            onSuccess: () => s.showToast("Limits saved. The next run uses them."),
            onError: (error) => s.showToast(error instanceof Error ? error.message : "Could not save limits"),
          },
        )
      }
    />
  );
}
