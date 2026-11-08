"use client";

import { useParams } from "next/navigation";
import { useResto } from "@/components/resto-provider";
import { AgentSettingsPage } from "@/screens/system";

export default function AgentSettingsPageRoute() {
  const s = useResto();
  const { id } = useParams<{ id: string }>();
  return <AgentSettingsPage id={id} records={s.agentRecords} setRecords={s.setAgentRecords} showToast={s.showToast} openPanel={s.setPanel} />;
}
