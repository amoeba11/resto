"use client";

import { useResto } from "@/components/resto-provider";
import { SchedulePage } from "@/screens/labor";

export default function SchedulePageRoute() {
  const s = useResto();
  return <SchedulePage shifts={s.shifts} setShifts={s.setShifts} selectedOutlet={s.selectedOutlet} approvals={s.approvals} updateApproval={s.updateApproval} showToast={s.showToast} openPanel={s.setPanel} />;
}
