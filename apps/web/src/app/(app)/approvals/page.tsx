"use client";

import { useResto } from "@/components/resto-provider";
import { ApprovalsPage } from "@/screens/today";

export default function ApprovalsPageRoute() {
  const s = useResto();
  return <ApprovalsPage approvals={s.approvals} selectedOutlet={s.selectedOutlet} updateApproval={s.updateApproval} openRecord={s.openRecord} openPanel={s.setPanel} />;
}
