"use client";

import { useResto } from "@/components/resto-provider";
import { WastePage } from "@/screens/stock";

export default function WastePageRoute() {
  const s = useResto();
  return <WastePage logs={s.wasteLogs} approvals={s.approvals} setApprovals={s.setApprovals} showToast={s.showToast} openPanel={s.setPanel} selectedOutlet={s.selectedOutlet} />;
}
