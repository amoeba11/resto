"use client";

import { useResto } from "@/components/resto-provider";
import { CampaignsPage } from "@/screens/customers";

export default function CampaignsPageRoute() {
  const s = useResto();
  return <CampaignsPage records={s.campaigns} navigate={s.navigate} openPanel={s.setPanel} selectedOutlet={s.selectedOutlet} />;
}
