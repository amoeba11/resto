"use client";

import { useResto } from "@/components/resto-provider";
import { AgentsPage } from "@/screens/system";

export default function AgentsPageRoute() {
  const s = useResto();
  return <AgentsPage records={s.agentRecords} setRecords={s.setAgentRecords} navigate={s.navigate} openPanel={s.setPanel} />;
}
