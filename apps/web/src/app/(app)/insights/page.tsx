"use client";

import { useResto } from "@/components/resto-provider";
import { InsightsPage } from "@/screens/planning";

export default function InsightsPageRoute() {
  const s = useResto();
  return <InsightsPage navigate={s.navigate} showToast={s.showToast} openPanel={s.setPanel} selectedOutlet={s.selectedOutlet} />;
}
