"use client";

import { useResto } from "@/components/resto-provider";
import { PayrollPage } from "@/screens/finance";

export default function PayrollPageRoute() {
  const s = useResto();
  return <PayrollPage records={s.timesheets} showToast={s.showToast} openPanel={s.setPanel} selectedOutlet={s.selectedOutlet} />;
}
