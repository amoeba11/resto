"use client";

import { useResto } from "@/components/resto-provider";
import { IntegrationsPage } from "@/screens/system";

export default function IntegrationsPageRoute() {
  const s = useResto();
  return <IntegrationsPage records={s.integrationRecords} setRecords={s.setIntegrationRecords} showToast={s.showToast} openPanel={s.setPanel} />;
}
